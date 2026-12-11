using System;
using System.Drawing;
using System.Windows.Forms;

namespace RemoteAgent;

/// <summary>托盘应用：承载配置、连接管理与被控悬浮提示。</summary>
internal sealed class TrayApp : ApplicationContext
{
    readonly NotifyIcon _tray;
    readonly AgentConfig _config;
    RelayClient? _client;
    OverlayForm? _overlay;

    public TrayApp(AgentConfig config)
    {
        _config = config;

        _tray = new NotifyIcon
        {
            Icon = SystemIcons.Application,
            Text = "远程协助 Agent · 未连接",
            Visible = true,
        };
        _tray.DoubleClick += (_, _) => ShowConfig();
        _tray.Click += (_, _) => ShowOverlay();

        var menu = new ContextMenuStrip();
        menu.Items.Add("配置...", null, (_, _) => ShowConfig());
        menu.Items.Add("重新连接", null, (_, _) => _ = Reconnect());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("显示/隐藏被控提示", null, (_, _) => ToggleOverlay());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("退出", null, (_, _) => ExitApplication());
        _tray.ContextMenuStrip = menu;

        if (_config.ShowOverlay) ShowOverlay();
        if (!string.IsNullOrWhiteSpace(_config.EnrollmentCode))
            _ = Reconnect();
        else
            ShowConfig();
    }

    void ShowOverlay()
    {
        if (_overlay is null || _overlay.IsDisposed)
        {
            _overlay = new OverlayForm();
            _overlay.Show();
        }
        else
        {
            _overlay.Show();
            _overlay.BringToFront();
        }
    }

    void ToggleOverlay()
    {
        if (_overlay is null || _overlay.IsDisposed) { ShowOverlay(); return; }
        if (_overlay.Visible) _overlay.Hide(); else _overlay.Show();
    }

    async Task Reconnect()
    {
        _client?.Dispose();
        _client = new RelayClient(_config, Log, (connected, status) =>
        {
            SetTrayStatus(status);
            if (_overlay is not null && !_overlay.IsDisposed)
                _overlay.SetStatus(connected, status);
        });
        await _client.StartAsync();
    }

    void SetTrayStatus(string status)
    {
        // ApplicationContext 无 Invoke；NotifyIcon.Text 从后台线程赋值在 WinForms 中是安全的
        try { _tray.Text = $"远程协助 Agent · {status}"; }
        catch (InvalidOperationException) { /* 托盘正在释放 */ }
    }

    void Log(string message)
    {
        if (_overlay is not null && !_overlay.IsDisposed)
            _overlay.AppendLog(message);
        Console.WriteLine($"[agent] {message}");
    }

    void ShowConfig()
    {
        using var form = new ConfigForm(_config);
        if (form.ShowDialog() == DialogResult.OK)
        {
            _config.Save();
            _ = Reconnect();
        }
    }

    void ExitApplication()
    {
        _client?.Dispose();
        _tray.Visible = false;
        _tray.Dispose();
        ExitThread();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _tray.Dispose();
        base.Dispose(disposing);
    }
}
