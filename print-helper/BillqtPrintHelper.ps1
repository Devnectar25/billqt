# Billqt Print Helper
# Prints Billqt receipts straight to a cable / USB receipt printer (e.g. POS80) with no print window.
# It runs in the background on the shop PC and listens only on this computer (http://127.0.0.1:17777):
#   GET  /status            -> {"ok":true,"app":"billqt-print-helper","version":"1.0.0","printer":"POS80"}
#   GET  /printers          -> {"printers":["POS80","Microsoft Print to PDF"],"default":"POS80"}
#   POST /print?printer=X   body: the receipt as base64 printer commands (ESC/POS) -> {"ok":true}
# The receipt goes to the Windows printer as RAW data, so the printer's own driver must be installed (it is when
# Windows already prints to it). Without ?printer= it uses the Windows default printer.
# Started by Start-BillqtPrintHelper.vbs (hidden window); installed to run at sign-in by Install-BillqtPrintHelper.bat.

$ErrorActionPreference = 'Stop'
$Port = 17777

# Websites allowed to print through the helper. Others are refused, so no other site can print on this PC.
# Add your own Billqt address to allowed-origins.txt (one per line) next to this file.
$AllowedOrigins = @(
  'http://localhost:3000', 'http://127.0.0.1:3000',
  'http://localhost:5173', 'http://127.0.0.1:5173',
  'capacitor://localhost', 'http://localhost', 'https://localhost',
  'https://www.billqt.com', 'https://billqt.com'
)
$originsFile = Join-Path $PSScriptRoot 'allowed-origins.txt'
if (Test-Path $originsFile) {
  $AllowedOrigins += Get-Content $originsFile | ForEach-Object { $_.Trim().TrimEnd('/') } | Where-Object { $_ -and -not $_.StartsWith('#') }
}

Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class BillqtRawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }
  [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool ClosePrinter(IntPtr handle);
  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern int StartDocPrinter(IntPtr handle, int level, [In] DOCINFO di);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndDocPrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool StartPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool WritePrinter(IntPtr handle, IntPtr bytes, int count, out int written);

  // Sends the bytes to the printer as one RAW job; returns "" when it worked, else the reason
  public static string Send(string printer, byte[] data) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) return "Printer not found: " + printer + " (error " + Marshal.GetLastWin32Error() + ")";
    try {
      var di = new DOCINFO { pDocName = "Billqt receipt", pDataType = "RAW" };
      if (StartDocPrinter(h, 1, di) == 0) return "Could not start the print job (error " + Marshal.GetLastWin32Error() + ")";
      try {
        if (!StartPagePrinter(h)) return "Could not start the page (error " + Marshal.GetLastWin32Error() + ")";
        IntPtr buf = Marshal.AllocCoTaskMem(data.Length);
        try {
          Marshal.Copy(data, 0, buf, data.Length);
          int written;
          bool ok = WritePrinter(h, buf, data.Length, out written);
          EndPagePrinter(h);
          if (!ok || written != data.Length) return "The printer did not take the receipt (error " + Marshal.GetLastWin32Error() + ")";
        } finally { Marshal.FreeCoTaskMem(buf); }
      } finally { EndDocPrinter(h); }
      return "";
    } finally { ClosePrinter(h); }
  }
}
'@

function Get-DefaultPrinter { (New-Object System.Drawing.Printing.PrinterSettings).PrinterName }
function Get-Printers { @([System.Drawing.Printing.PrinterSettings]::InstalledPrinters) }
function ConvertTo-JsonText([string]$s) { '"' + ($s -replace '\\', '\\\\' -replace '"', '\"' -replace "`r", '' -replace "`n", ' ') + '"' }

function Send-Response($stream, [int]$code, [string]$status, [string]$body, [string]$origin) {
  $headers = "HTTP/1.1 $code $status`r`nContent-Type: application/json; charset=utf-8`r`nCache-Control: no-store`r`nConnection: close`r`n"
  if ($origin) {
    $headers += "Access-Control-Allow-Origin: $origin`r`nVary: Origin`r`nAccess-Control-Allow-Methods: GET, POST, OPTIONS`r`n"
    $headers += "Access-Control-Allow-Headers: Content-Type`r`nAccess-Control-Allow-Private-Network: true`r`nAccess-Control-Max-Age: 600`r`n"
  }
  $bodyBytes = [System.Text.Encoding]::UTF8.GetBytes($body)
  $headers += "Content-Length: $($bodyBytes.Length)`r`n`r`n"
  $head = [System.Text.Encoding]::ASCII.GetBytes($headers)
  $stream.Write($head, 0, $head.Length)
  if ($bodyBytes.Length) { $stream.Write($bodyBytes, 0, $bodyBytes.Length) }
}

function Test-Origin([string]$origin) {
  if (-not $origin) { return $true }   # not from a web page (e.g. a test from this PC)
  $o = $origin.TrimEnd('/')
  return ($AllowedOrigins -contains $o) -or ($o -match '^https://[a-z0-9-]+\.vercel\.app$')
}

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
try { $listener.Start() } catch { exit 0 }   # already running
Write-Host "Billqt Print Helper listening on http://127.0.0.1:$Port"

while ($true) {
  $client = $listener.AcceptTcpClient()
  try {
    $client.ReceiveTimeout = 5000
    $stream = $client.GetStream()
    # read the request head
    $buf = New-Object byte[] 65536
    $ms = New-Object System.IO.MemoryStream
    $headEnd = -1
    while ($headEnd -lt 0) {
      $n = $stream.Read($buf, 0, $buf.Length)
      if ($n -le 0) { break }
      $ms.Write($buf, 0, $n)
      $text = [System.Text.Encoding]::ASCII.GetString($ms.ToArray())
      $headEnd = $text.IndexOf("`r`n`r`n")
      if ($ms.Length -gt 262144) { break }
    }
    if ($headEnd -lt 0) { continue }
    $all = $ms.ToArray()
    $head = [System.Text.Encoding]::ASCII.GetString($all, 0, $headEnd)
    $lines = $head -split "`r`n"
    $parts = $lines[0] -split ' '
    $method = $parts[0]; $target = $parts[1]
    $hdr = @{}
    foreach ($l in $lines[1..($lines.Length - 1)]) { $i = $l.IndexOf(':'); if ($i -gt 0) { $hdr[$l.Substring(0, $i).Trim().ToLower()] = $l.Substring($i + 1).Trim() } }
    $origin = $hdr['origin']
    if (-not (Test-Origin $origin)) { Send-Response $stream 403 'Forbidden' '{"ok":false,"error":"This website may not print here"}' ''; continue }
    $allow = $origin

    # the request body
    $len = 0; if ($hdr['content-length']) { $len = [int]$hdr['content-length'] }
    if ($len -gt 5242880) { Send-Response $stream 413 'Too Large' '{"ok":false,"error":"Receipt too large"}' $allow; continue }
    $bodyStart = $headEnd + 4
    $have = $all.Length - $bodyStart
    $body = New-Object byte[] $len
    if ($have -gt 0) { [Array]::Copy($all, $bodyStart, $body, 0, [Math]::Min($have, $len)) }
    $got = [Math]::Min([Math]::Max($have, 0), $len)
    while ($got -lt $len) { $n = $stream.Read($body, $got, $len - $got); if ($n -le 0) { break }; $got += $n }

    $path = $target.Split('?')[0]
    $query = @{}
    if ($target.Contains('?')) { foreach ($kv in $target.Split('?')[1].Split('&')) { $p = $kv.Split('=', 2); if ($p.Length -eq 2) { $query[[Uri]::UnescapeDataString($p[0])] = [Uri]::UnescapeDataString($p[1].Replace('+', ' ')) } } }

    if ($method -eq 'OPTIONS') { Send-Response $stream 204 'No Content' '' $allow; continue }
    if ($method -eq 'GET' -and $path -eq '/status') {
      Send-Response $stream 200 'OK' ('{"ok":true,"app":"billqt-print-helper","version":"1.0.0","printer":' + (ConvertTo-JsonText (Get-DefaultPrinter)) + '}') $allow; continue
    }
    if ($method -eq 'GET' -and $path -eq '/printers') {
      $names = (Get-Printers | ForEach-Object { ConvertTo-JsonText $_ }) -join ','
      Send-Response $stream 200 'OK' ('{"printers":[' + $names + '],"default":' + (ConvertTo-JsonText (Get-DefaultPrinter)) + '}') $allow; continue
    }
    if ($method -eq 'POST' -and $path -eq '/print') {
      $printer = $query['printer']; if (-not $printer) { $printer = Get-DefaultPrinter }
      try { $data = [Convert]::FromBase64String([System.Text.Encoding]::ASCII.GetString($body).Trim()) }
      catch { Send-Response $stream 400 'Bad Request' '{"ok":false,"error":"The receipt could not be read"}' $allow; continue }
      $err = [BillqtRawPrinter]::Send($printer, $data)
      if ($err) { Send-Response $stream 500 'Error' ('{"ok":false,"error":' + (ConvertTo-JsonText $err) + ',"printer":' + (ConvertTo-JsonText $printer) + '}') $allow }
      else { Send-Response $stream 200 'OK' ('{"ok":true,"printer":' + (ConvertTo-JsonText $printer) + '}') $allow }
      continue
    }
    Send-Response $stream 404 'Not Found' '{"ok":false,"error":"Not found"}' $allow
  } catch {
    # one bad request never stops the helper
  } finally {
    $client.Close()
  }
}
