using System.Text.Json;

namespace RemoteAgent;

internal sealed class AgentConfig
{
    public string ServerUrl { get; set; } = "wss://localhost:7909";
    public string EnrollmentCode { get; set; } = "";
    public bool AllowExec { get; set; } = false;
    public int Fps { get; set; } = 8;
    public int MaxWidth { get; set; } = 1280;
    public long Quality { get; set; } = 70;
    public bool ShowOverlay { get; set; } = true;
    public bool StartMinimized { get; set; } = true;

    static string ConfigDir => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
        "remotecontrol-agent");

    static string ConfigPath => Path.Combine(ConfigDir, "config.json");

    public static AgentConfig Load()
    {
        try
        {
            if (File.Exists(ConfigPath))
            {
                var json = File.ReadAllText(ConfigPath);
                return JsonSerializer.Deserialize<AgentConfig>(json) ?? new AgentConfig();
            }
        }
        catch { /* 配置损坏时用默认值 */ }
        return new AgentConfig();
    }

    public void Save()
    {
        try
        {
            Directory.CreateDirectory(ConfigDir);
            var json = JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true });
            File.WriteAllText(ConfigPath, json);
        }
        catch { /* 无法保存配置时忽略 */ }
    }

    /// <summary>把 https:// 转成 wss://，http:// 转成 ws://。</summary>
    public string WebSocketUrl
    {
        get
        {
            var url = ServerUrl.Trim().TrimEnd('/');
            if (url.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                url = "wss://" + url[8..];
            else if (url.StartsWith("http://", StringComparison.OrdinalIgnoreCase))
                url = "ws://" + url[7..];
            else if (!url.StartsWith("ws://", StringComparison.OrdinalIgnoreCase)
                     && !url.StartsWith("wss://", StringComparison.OrdinalIgnoreCase))
                url = "wss://" + url;

            var code = Uri.EscapeDataString(EnrollmentCode);
            var v = Uri.EscapeDataString(DateTime.UtcNow.Ticks.ToString());
            return $"{url}/ws?role=agent&code={code}&version=1.0.0&v={v}";
        }
    }
}
