$root = [IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\') + '\'
$listener = [Net.HttpListener]::new()
$listener.Prefixes.Add('http://127.0.0.1:8000/')

try {
    $listener.Start()
    Write-Host 'SKYBREAK is running at http://127.0.0.1:8000'
    Write-Host 'Press Ctrl+C to stop the local server.'

    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $relativePath = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath.TrimStart('/'))
        if ([string]::IsNullOrWhiteSpace($relativePath)) {
            $relativePath = 'index.html'
        }

        $file = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $relativePath))
        if (!$file.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -or !(Test-Path -LiteralPath $file -PathType Leaf)) {
            $context.Response.StatusCode = 404
            $context.Response.Close()
            continue
        }

        $context.Response.ContentType = switch ([IO.Path]::GetExtension($file).ToLowerInvariant()) {
            '.html' { 'text/html; charset=utf-8' }
            '.js'   { 'text/javascript; charset=utf-8' }
            '.css'  { 'text/css; charset=utf-8' }
            '.jpg'  { 'image/jpeg' }
            '.png'  { 'image/png' }
            default { 'application/octet-stream' }
        }
        $bytes = [IO.File]::ReadAllBytes($file)
        $context.Response.ContentLength64 = $bytes.Length
        if ($context.Request.HttpMethod -ne 'HEAD') {
            $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
        }
        $context.Response.Close()
    }
}
finally {
    $listener.Stop()
    $listener.Close()
}
