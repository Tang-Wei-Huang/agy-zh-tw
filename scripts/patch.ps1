[CmdletBinding()]
param(
    [ValidateSet('install', 'restore', 'status')]
    [string]$Action = 'install',

    [string]$AsarPath = "$env:LOCALAPPDATA\Programs\Antigravity\resources\app.asar",

    [switch]$SkipProcessCheck
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir
$SrcAgyZhDir = Join-Path $RepoRoot 'src\agy-zh'
$BakPath = "$AsarPath.bak"

$csharpSource = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

public class AgyAsarStatus
{
    public bool Exists { get; set; }
    public bool BackupExists { get; set; }
    public bool IsPatched { get; set; }
    public string Version { get; set; }
    public string ProductName { get; set; }
}

public class AgyAsarPatcher
{
    private const int IntegrityBlockSize = 4194304;
    private static readonly UTF8Encoding Utf8NoBom = new UTF8Encoding(false);

    private class AsarHeaderInfo
    {
        public long OffsetBase;
        public Dictionary<string, object> Root;
    }

    private class WriteChunk
    {
        public bool IsMemory;
        public byte[] Data;
        public long OrigOffset;
        public long OrigSize;
    }

    private static JavaScriptSerializer CreateSerializer()
    {
        JavaScriptSerializer ser = new JavaScriptSerializer();
        ser.MaxJsonLength = Int32.MaxValue;
        ser.RecursionLimit = 256;
        return ser;
    }

    private static AsarHeaderInfo ReadHeader(Stream fs)
    {
        fs.Seek(0, SeekOrigin.Begin);
        BinaryReader br = new BinaryReader(fs, Utf8NoBom, true);
        uint sizePrefix = br.ReadUInt32();
        if (sizePrefix != 4)
        {
            throw new InvalidDataException("Invalid ASAR pickle size prefix: " + sizePrefix);
        }
        uint headerPickleSize = br.ReadUInt32();
        uint jsonPayloadSize = br.ReadUInt32();
        uint jsonLen = br.ReadUInt32();
        if (jsonLen > headerPickleSize)
        {
            throw new InvalidDataException("Invalid ASAR header JSON length.");
        }
        byte[] jsonBytes = br.ReadBytes((int)jsonLen);
        if (jsonBytes.Length != (int)jsonLen)
        {
            throw new EndOfStreamException("Unexpected EOF while reading ASAR header JSON.");
        }

        string json = Utf8NoBom.GetString(jsonBytes);
        JavaScriptSerializer ser = CreateSerializer();
        Dictionary<string, object> root = ser.DeserializeObject(json) as Dictionary<string, object>;
        if (root == null || !root.ContainsKey("files"))
        {
            throw new InvalidDataException("ASAR header missing root 'files' object.");
        }

        AsarHeaderInfo info = new AsarHeaderInfo();
        info.OffsetBase = 8L + (long)headerPickleSize;
        info.Root = root;
        return info;
    }

    private static Dictionary<string, object> GetEntryByPath(Dictionary<string, object> root, string relativePath)
    {
        string[] parts = relativePath.Split(new char[] { '/' }, StringSplitOptions.RemoveEmptyEntries);
        Dictionary<string, object> current = root;
        for (int i = 0; i < parts.Length; i++)
        {
            if (current == null || !current.ContainsKey("files"))
            {
                return null;
            }
            Dictionary<string, object> files = current["files"] as Dictionary<string, object>;
            if (files == null || !files.ContainsKey(parts[i]))
            {
                return null;
            }
            current = files[parts[i]] as Dictionary<string, object>;
        }
        return current;
    }

    private static byte[] ReadPackedEntryBytes(Stream fs, long offsetBase, Dictionary<string, object> entry)
    {
        if (entry == null)
        {
            throw new FileNotFoundException("ASAR entry not found.");
        }
        if (entry.ContainsKey("unpacked") && Convert.ToBoolean(entry["unpacked"]))
        {
            throw new InvalidOperationException("Cannot read packed bytes from an unpacked ASAR entry.");
        }
        long size = Convert.ToInt64(entry["size"]);
        long offset = Convert.ToInt64(entry["offset"]);
        fs.Seek(offsetBase + offset, SeekOrigin.Begin);
        byte[] buf = new byte[size];
        int totalRead = 0;
        while (totalRead < (int)size)
        {
            int read = fs.Read(buf, totalRead, (int)size - totalRead);
            if (read <= 0)
            {
                throw new EndOfStreamException("Unexpected EOF reading ASAR entry.");
            }
            totalRead += read;
        }
        return buf;
    }

    private static string ToLowerHex(byte[] bytes)
    {
        StringBuilder sb = new StringBuilder(bytes.Length * 2);
        for (int i = 0; i < bytes.Length; i++)
        {
            sb.Append(bytes[i].ToString("x2"));
        }
        return sb.ToString();
    }

    private static Dictionary<string, object> ComputeIntegrity(byte[] data)
    {
        using (SHA256 sha = SHA256.Create())
        {
            string fullHash = ToLowerHex(sha.ComputeHash(data));
            List<string> blocks = new List<string>();
            if (data.Length == 0)
            {
                blocks.Add(fullHash);
            }
            else
            {
                for (int pos = 0; pos < data.Length; pos += IntegrityBlockSize)
                {
                    int chunkLen = Math.Min(IntegrityBlockSize, data.Length - pos);
                    byte[] blockHash = sha.ComputeHash(data, pos, chunkLen);
                    blocks.Add(ToLowerHex(blockHash));
                }
            }

            Dictionary<string, object> integrity = new Dictionary<string, object>();
            integrity["algorithm"] = "SHA256";
            integrity["hash"] = fullHash;
            integrity["blockSize"] = IntegrityBlockSize;
            integrity["blocks"] = blocks.ToArray();
            return integrity;
        }
    }

    private static byte[] PatchPreloadBundle(
        byte[] origBytes,
        string domTranslatorJs,
        string usagePanelJs,
        string composerEnhanceJs,
        string bootstrapJs)
    {
        string content = Utf8NoBom.GetString(origBytes);
        Regex rx = new Regex(@"[\r\n]*\/\*\s*AGY-ZH-PATCH-START\s*\*\/.*?\/\*\s*AGY-ZH-PATCH-END\s*\*\/[\r\n]*", RegexOptions.Singleline);
        string cleaned = rx.Replace(content, "\n").TrimEnd('\r', '\n');

        StringBuilder sb = new StringBuilder();
        sb.Append(cleaned);
        sb.Append("\n\n/* AGY-ZH-PATCH-START */\n");
        sb.Append("(function (hostRequire) {\n");
        sb.Append("  var modules = {\n");
        sb.Append("    './dom-translator': function (module, exports, require) {\n");
        sb.Append(domTranslatorJs.TrimEnd('\r', '\n')).Append("\n");
        sb.Append("    },\n");
        sb.Append("    './usage-panel': function (module, exports, require) {\n");
        sb.Append(usagePanelJs.TrimEnd('\r', '\n')).Append("\n");
        sb.Append("    },\n");
        sb.Append("    './composer-enhance': function (module, exports, require) {\n");
        sb.Append(composerEnhanceJs.TrimEnd('\r', '\n')).Append("\n");
        sb.Append("    },\n");
        sb.Append("    './bootstrap': function (module, exports, require) {\n");
        sb.Append(bootstrapJs.TrimEnd('\r', '\n')).Append("\n");
        sb.Append("    }\n");
        sb.Append("  };\n");
        sb.Append("  var cache = {};\n");
        sb.Append("  function localRequire(id) {\n");
        sb.Append("    if (id === 'electron') return hostRequire('electron');\n");
        sb.Append("    if (Object.prototype.hasOwnProperty.call(cache, id)) return cache[id].exports;\n");
        sb.Append("    if (!Object.prototype.hasOwnProperty.call(modules, id)) return hostRequire(id);\n");
        sb.Append("    var m = { exports: {} };\n");
        sb.Append("    cache[id] = m;\n");
        sb.Append("    modules[id](m, m.exports, localRequire);\n");
        sb.Append("    return m.exports;\n");
        sb.Append("  }\n");
        sb.Append("  try {\n");
        sb.Append("    localRequire('./bootstrap');\n");
        sb.Append("  } catch (e) {\n");
        sb.Append("    console.error('[agy-zh]', e);\n");
        sb.Append("  }\n");
        sb.Append("})(typeof require === 'function' ? require : function () { throw new Error('require unavailable'); });\n");
        sb.Append("/* AGY-ZH-PATCH-END */\n");
        return Utf8NoBom.GetBytes(sb.ToString());
    }

    private static byte[] PatchScriptBlock(byte[] origBytes, string requirePath)
    {
        string content = Utf8NoBom.GetString(origBytes);
        Regex rx = new Regex(@"[\r\n]*\/\*\s*AGY-ZH-PATCH-START\s*\*\/.*?\/\*\s*AGY-ZH-PATCH-END\s*\*\/[\r\n]*", RegexOptions.Singleline);
        string cleaned = rx.Replace(content, "\n").TrimEnd('\r', '\n');
        string block =
            "\n\n/* AGY-ZH-PATCH-START */\n" +
            "try { require('" + requirePath + "'); } catch (e) { console.error('[agy-zh]', e); }\n" +
            "/* AGY-ZH-PATCH-END */\n";
        return Utf8NoBom.GetBytes(cleaned + block);
    }

    private static string EscapeJsString(string value, char quoteChar)
    {
        StringBuilder sb = new StringBuilder(value.Length);
        for (int i = 0; i < value.Length; i++)
        {
            char c = value[i];
            if (c == '\\')
            {
                sb.Append("\\\\");
            }
            else if (c == quoteChar)
            {
                sb.Append('\\').Append(quoteChar);
            }
            else if (c == '\r')
            {
                sb.Append("\\r");
            }
            else if (c == '\n')
            {
                sb.Append("\\n");
            }
            else
            {
                sb.Append(c);
            }
        }
        return sb.ToString();
    }

    private static byte[] PatchMenuJs(byte[] origBytes, Dictionary<string, string> menuMap)
    {
        string content = Utf8NoBom.GetString(origBytes);
        foreach (KeyValuePair<string, string> kv in menuMap)
        {
            if (string.IsNullOrEmpty(kv.Key) || string.IsNullOrEmpty(kv.Value))
            {
                continue;
            }
            string sqTarget = "'" + EscapeJsString(kv.Key, '\'') + "'";
            string sqReplacement = "'" + EscapeJsString(kv.Value, '\'') + "'";
            content = content.Replace(sqTarget, sqReplacement);

            string dqTarget = "\"" + EscapeJsString(kv.Key, '"') + "\"";
            string dqReplacement = "\"" + EscapeJsString(kv.Value, '"') + "\"";
            content = content.Replace(dqTarget, dqReplacement);
        }
        return Utf8NoBom.GetBytes(content);
    }

    private static Dictionary<string, string> LoadMenuMap(string zhJsonPath)
    {
        string raw = File.ReadAllText(zhJsonPath, Utf8NoBom);
        JavaScriptSerializer ser = CreateSerializer();
        Dictionary<string, object> parsed = ser.DeserializeObject(raw) as Dictionary<string, object>;
        Dictionary<string, string> result = new Dictionary<string, string>();
        if (parsed != null && parsed.ContainsKey("menu"))
        {
            Dictionary<string, object> menuObj = parsed["menu"] as Dictionary<string, object>;
            if (menuObj != null)
            {
                foreach (KeyValuePair<string, object> kv in menuObj)
                {
                    if (kv.Value != null)
                    {
                        result[kv.Key] = kv.Value.ToString();
                    }
                }
            }
        }
        return result;
    }

    private static void WalkAndLayout(
        Dictionary<string, object> dirNode,
        string prefix,
        Dictionary<string, byte[]> replacements,
        List<WriteChunk> writeQueue,
        ref long currentOffset)
    {
        Dictionary<string, object> files = dirNode["files"] as Dictionary<string, object>;
        if (files == null)
        {
            return;
        }

        List<string> keys = new List<string>(files.Keys);
        foreach (string name in keys)
        {
            Dictionary<string, object> entry = files[name] as Dictionary<string, object>;
            if (entry == null)
            {
                continue;
            }
            string relPath = string.IsNullOrEmpty(prefix) ? name : (prefix + "/" + name);

            if (entry.ContainsKey("files"))
            {
                WalkAndLayout(entry, relPath, replacements, writeQueue, ref currentOffset);
                continue;
            }

            if (replacements.ContainsKey(relPath))
            {
                byte[] newBytes = replacements[relPath];
                entry["size"] = newBytes.Length;
                entry["offset"] = currentOffset.ToString();
                entry["integrity"] = ComputeIntegrity(newBytes);
                entry.Remove("unpacked");

                WriteChunk chunk = new WriteChunk();
                chunk.IsMemory = true;
                chunk.Data = newBytes;
                writeQueue.Add(chunk);
                currentOffset += newBytes.Length;
                continue;
            }

            if (entry.ContainsKey("unpacked") && Convert.ToBoolean(entry["unpacked"]))
            {
                continue;
            }

            long origSize = Convert.ToInt64(entry["size"]);
            long origOffset = Convert.ToInt64(entry["offset"]);
            entry["offset"] = currentOffset.ToString();

            WriteChunk origChunk = new WriteChunk();
            origChunk.IsMemory = false;
            origChunk.OrigOffset = origOffset;
            origChunk.OrigSize = origSize;
            writeQueue.Add(origChunk);
            currentOffset += origSize;
        }
    }

    private static void CopyRange(Stream src, Stream dst, long offset, long length, byte[] buffer)
    {
        if (length <= 0)
        {
            return;
        }
        src.Seek(offset, SeekOrigin.Begin);
        long remaining = length;
        while (remaining > 0)
        {
            int toRead = (int)Math.Min(buffer.Length, remaining);
            int read = src.Read(buffer, 0, toRead);
            if (read <= 0)
            {
                throw new EndOfStreamException("Unexpected EOF copying ASAR payload.");
            }
            dst.Write(buffer, 0, read);
            remaining -= read;
        }
    }

    public static AgyAsarStatus GetStatus(string asarPath)
    {
        AgyAsarStatus status = new AgyAsarStatus();
        status.Exists = File.Exists(asarPath);
        status.BackupExists = File.Exists(asarPath + ".bak");
        status.IsPatched = false;
        status.Version = "unknown";
        status.ProductName = "Antigravity";

        if (!status.Exists)
        {
            return status;
        }

        using (FileStream fs = new FileStream(asarPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
        {
            AsarHeaderInfo header = ReadHeader(fs);
            Dictionary<string, object> bootstrapEntry = GetEntryByPath(header.Root, "dist/agy-zh/bootstrap.js");
            status.IsPatched = (bootstrapEntry != null);

            Dictionary<string, object> pkgEntry = GetEntryByPath(header.Root, "package.json");
            if (pkgEntry != null && !(pkgEntry.ContainsKey("unpacked") && Convert.ToBoolean(pkgEntry["unpacked"])))
            {
                byte[] pkgBytes = ReadPackedEntryBytes(fs, header.OffsetBase, pkgEntry);
                string pkgJson = Utf8NoBom.GetString(pkgBytes);
                JavaScriptSerializer ser = CreateSerializer();
                Dictionary<string, object> pkgObj = ser.DeserializeObject(pkgJson) as Dictionary<string, object>;
                if (pkgObj != null)
                {
                    if (pkgObj.ContainsKey("version") && pkgObj["version"] != null)
                    {
                        status.Version = pkgObj["version"].ToString();
                    }
                    if (pkgObj.ContainsKey("productName") && pkgObj["productName"] != null)
                    {
                        status.ProductName = pkgObj["productName"].ToString();
                    }
                }
            }
        }

        return status;
    }

    public static void Patch(string asarPath, string srcAgyZhDir)
    {
        if (!File.Exists(asarPath))
        {
            throw new FileNotFoundException("app.asar not found: " + asarPath);
        }
        if (!Directory.Exists(srcAgyZhDir))
        {
            throw new DirectoryNotFoundException("Source directory not found: " + srcAgyZhDir);
        }

        string zhJsonPath = Path.Combine(srcAgyZhDir, "zh-tw.json");
        if (!File.Exists(zhJsonPath))
        {
            throw new FileNotFoundException("Dictionary not found: " + zhJsonPath);
        }
        Dictionary<string, string> menuMap = LoadMenuMap(zhJsonPath);

        string tmpPath = asarPath + ".tmp";
        if (File.Exists(tmpPath))
        {
            File.Delete(tmpPath);
        }

        try
        {
            using (FileStream origFs = new FileStream(asarPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
            {
                AsarHeaderInfo header = ReadHeader(origFs);

                Dictionary<string, object> distEntry = GetEntryByPath(header.Root, "dist");
                if (distEntry == null || !distEntry.ContainsKey("files"))
                {
                    throw new InvalidDataException("ASAR header missing 'dist' directory.");
                }
                Dictionary<string, object> distFiles = distEntry["files"] as Dictionary<string, object>;

                Dictionary<string, object> preloadEntry = GetEntryByPath(header.Root, "dist/preload.js");
                Dictionary<string, object> mainEntry = GetEntryByPath(header.Root, "dist/main.js");
                Dictionary<string, object> menuEntry = GetEntryByPath(header.Root, "dist/menu.js");

                if (preloadEntry == null || mainEntry == null || menuEntry == null)
                {
                    throw new FileNotFoundException("Expected dist/preload.js, dist/main.js, or dist/menu.js missing in ASAR.");
                }

                string domTranslatorJs = File.ReadAllText(Path.Combine(srcAgyZhDir, "dom-translator.js"), Utf8NoBom);
                string usagePanelJs = File.ReadAllText(Path.Combine(srcAgyZhDir, "usage-panel.js"), Utf8NoBom);
                string composerEnhanceJs = File.ReadAllText(Path.Combine(srcAgyZhDir, "composer-enhance.js"), Utf8NoBom);
                string bootstrapJs = File.ReadAllText(Path.Combine(srcAgyZhDir, "bootstrap.js"), Utf8NoBom);

                Dictionary<string, byte[]> replacements = new Dictionary<string, byte[]>();
                replacements["dist/preload.js"] = PatchPreloadBundle(
                    ReadPackedEntryBytes(origFs, header.OffsetBase, preloadEntry),
                    domTranslatorJs,
                    usagePanelJs,
                    composerEnhanceJs,
                    bootstrapJs
                );
                replacements["dist/main.js"] = PatchScriptBlock(
                    ReadPackedEntryBytes(origFs, header.OffsetBase, mainEntry),
                    "./agy-zh/usage-ipc"
                );
                replacements["dist/menu.js"] = PatchMenuJs(
                    ReadPackedEntryBytes(origFs, header.OffsetBase, menuEntry),
                    menuMap
                );

                Dictionary<string, object> agyZhFiles = new Dictionary<string, object>();
                string[] srcFiles = Directory.GetFiles(srcAgyZhDir);
                Array.Sort(srcFiles, StringComparer.Ordinal);
                for (int i = 0; i < srcFiles.Length; i++)
                {
                    string filePath = srcFiles[i];
                    string fileName = Path.GetFileName(filePath);
                    string relPath = "dist/agy-zh/" + fileName;
                    replacements[relPath] = File.ReadAllBytes(filePath);
                    agyZhFiles[fileName] = new Dictionary<string, object>();
                }

                Dictionary<string, object> agyZhDirNode = new Dictionary<string, object>();
                agyZhDirNode["files"] = agyZhFiles;
                distFiles["agy-zh"] = agyZhDirNode;

                List<WriteChunk> writeQueue = new List<WriteChunk>();
                long currentOffset = 0;
                WalkAndLayout(header.Root, "", replacements, writeQueue, ref currentOffset);

                JavaScriptSerializer ser = CreateSerializer();
                string newJson = ser.Serialize(header.Root);
                byte[] jsonBytes = Utf8NoBom.GetBytes(newJson);
                int alignedJsonLen = (jsonBytes.Length + 3) & ~3;
                int padLen = alignedJsonLen - jsonBytes.Length;
                uint jsonPayloadSize = (uint)(alignedJsonLen + 4);
                uint headerPickleSize = jsonPayloadSize + 4;

                using (FileStream outFs = new FileStream(tmpPath, FileMode.Create, FileAccess.Write, FileShare.None))
                using (BinaryWriter bw = new BinaryWriter(outFs, Utf8NoBom, true))
                {
                    bw.Write((uint)4);
                    bw.Write(headerPickleSize);
                    bw.Write(jsonPayloadSize);
                    bw.Write((uint)jsonBytes.Length);
                    bw.Write(jsonBytes);
                    if (padLen > 0)
                    {
                        bw.Write(new byte[padLen]);
                    }
                    bw.Flush();

                    byte[] copyBuf = new byte[1048576];
                    for (int i = 0; i < writeQueue.Count; i++)
                    {
                        WriteChunk chunk = writeQueue[i];
                        if (chunk.IsMemory)
                        {
                            outFs.Write(chunk.Data, 0, chunk.Data.Length);
                        }
                        else
                        {
                            CopyRange(origFs, outFs, header.OffsetBase + chunk.OrigOffset, chunk.OrigSize, copyBuf);
                        }
                    }
                    outFs.Flush();
                }
            }

            try
            {
                File.Replace(tmpPath, asarPath, null);
            }
            catch (Exception)
            {
                if (File.Exists(asarPath))
                {
                    File.Delete(asarPath);
                }
                File.Move(tmpPath, asarPath);
            }
        }
        catch
        {
            if (File.Exists(tmpPath))
            {
                try { File.Delete(tmpPath); } catch { }
            }
            throw;
        }
    }
}
'@

if (-not ([System.Management.Automation.PSTypeName]'AgyAsarPatcher').Type) {
    Add-Type -TypeDefinition $csharpSource -ReferencedAssemblies System.Web.Extensions
}

function Assert-AntigravityClosed {
    if ($SkipProcessCheck) {
        return
    }
    $procs = Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue
    if ($procs) {
        $pids = ($procs | ForEach-Object { $_.Id }) -join ', '
        Write-Host "[ERROR] Antigravity is currently running (PID: $pids)." -ForegroundColor Red
        Write-Host "        Please close Antigravity completely before running '$Action', or pass -SkipProcessCheck." -ForegroundColor Yellow
        exit 1
    }
}

switch ($Action) {
    'status' {
        $status = [AgyAsarPatcher]::GetStatus($AsarPath)
        Write-Host "=== Antigravity zh-TW Patch Status ===" -ForegroundColor Cyan
        Write-Host "ASAR Path   : $AsarPath"
        Write-Host "ASAR Exists : $($status.Exists)"
        if ($status.Exists) {
            Write-Host "App Version : $($status.ProductName) $($status.Version)"
            Write-Host "Patched     : $($status.IsPatched)"
        }
        Write-Host "Backup (.bak): $($status.BackupExists) ($BakPath)"
        exit 0
    }

    'restore' {
        Assert-AntigravityClosed
        if (-not (Test-Path -LiteralPath $BakPath)) {
            Write-Host "[ERROR] Backup file not found: $BakPath" -ForegroundColor Red
            exit 1
        }
        $tmpRestore = "$AsarPath.restore.tmp"
        Copy-Item -LiteralPath $BakPath -Destination $tmpRestore -Force
        try {
            [System.IO.File]::Replace($tmpRestore, $AsarPath, $null)
        } catch {
            if (Test-Path -LiteralPath $AsarPath) {
                Remove-Item -LiteralPath $AsarPath -Force
            }
            Move-Item -LiteralPath $tmpRestore -Destination $AsarPath -Force
        }
        Write-Host "[OK] Restored original app.asar from backup: $BakPath" -ForegroundColor Green
        exit 0
    }

    'install' {
        Assert-AntigravityClosed
        if (-not (Test-Path -LiteralPath $AsarPath)) {
            Write-Host "[ERROR] Target app.asar not found: $AsarPath" -ForegroundColor Red
            exit 1
        }
        if (-not (Test-Path -LiteralPath $SrcAgyZhDir)) {
            Write-Host "[ERROR] Source directory not found: $SrcAgyZhDir" -ForegroundColor Red
            exit 1
        }

        $status = [AgyAsarPatcher]::GetStatus($AsarPath)
        if (-not $status.BackupExists -or -not $status.IsPatched) {
            Write-Host "[INFO] Creating backup at: $BakPath" -ForegroundColor Cyan
            Copy-Item -LiteralPath $AsarPath -Destination $BakPath -Force
        } else {
            Write-Host "[INFO] Existing backup preserved (app.asar already patched): $BakPath" -ForegroundColor DarkGray
        }

        Write-Host "[INFO] Patching $AsarPath ..." -ForegroundColor Cyan
        [AgyAsarPatcher]::Patch($AsarPath, $SrcAgyZhDir)

        $postStatus = [AgyAsarPatcher]::GetStatus($AsarPath)
        if (-not $postStatus.IsPatched) {
            Write-Host "[ERROR] Verification failed after patching: dist/agy-zh/bootstrap.js missing." -ForegroundColor Red
            exit 1
        }
        Write-Host "[OK] Successfully patched $($postStatus.ProductName) $($postStatus.Version) with Traditional Chinese (zh-TW) & Usage Analytics." -ForegroundColor Green
        exit 0
    }
}
