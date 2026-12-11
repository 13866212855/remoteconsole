using System;
using System.Drawing;
using System.Windows.Forms;

namespace RemoteAgent;

/// <summary>被控提示悬浮窗：始终置顶，提示使用者正在被远程控制并可隐藏。</summary>
internal sealed class OverlayForm : Form
{
    readonly Label _status = new()
    {
        Text = "○ 远程协助 · 正在启动",
        ForeColor = Color.White,
        BackColor = Color.Transparent,
        Dock = DockStyle.Top,
        Padding = new Padding(0, 6, 0, 0),
        TextAlign = ContentAlignment.MiddleCenter,
    };
    readonly Label _hint = new()
    {
        Text = "日志可查看连接、鉴权与指令执行情况",
        ForeColor = Color.FromArgb(200, 230, 255),
        BackColor = Color.Transparent,
        Dock = DockStyle.Top,
        Font = new Font("Microsoft YaHei", 8F),
        TextAlign = ContentAlignment.MiddleCenter,
    };
    readonly Button _hide = new() { Text = "隐藏", Size = new Size(56, 24), FlatStyle = FlatStyle.Flat };
    readonly TextBox _log = new()
    {
        Multiline = true,
        ReadOnly = true,
        Dock = DockStyle.Fill,
        BackColor = Color.FromArgb(20, 30, 45),
        ForeColor = Color.FromArgb(160, 200, 230),
        BorderStyle = BorderStyle.None,
        ScrollBars = ScrollBars.Vertical,
        Font = new Font("Consolas", 8F),
    };

    public OverlayForm()
    {
        Text = "远程协助 Agent 状态与日志";
        FormBorderStyle = FormBorderStyle.None;
        BackColor = Color.FromArgb(16, 24, 38);
        Opacity = 0.88;
        TopMost = true;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        var screen = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1920, 1080);
        Location = new Point(screen.Right - 344, screen.Top + 16);
        Size = new Size(328, 212);

        _hide.FlatAppearance.BorderSize = 0;
        _hide.ForeColor = Color.White;
        _hide.Click += (_, _) => Hide();

        var header = new Panel { Dock = DockStyle.Top, Height = 56 };
        header.Controls.Add(_status);
        header.Controls.Add(_hint);

        var footer = new FlowLayoutPanel
        {
            Dock = DockStyle.Bottom,
            Height = 32,
            FlowDirection = FlowDirection.RightToLeft,
            Padding = new Padding(0, 4, 8, 0),
        };
        footer.Controls.Add(_hide);

        Controls.Add(_log);
        Controls.Add(footer);
        Controls.Add(header);
    }

    // WebSocket 回调来自后台线程；用 Post 而不是 Send，避免在网络线程上阻塞等待 UI。
    void Post(Action action)
    {
        if (IsDisposed || !IsHandleCreated) return;
        try
        {
            BeginInvoke(action);
        }
        catch (InvalidOperationException)
        {
            // 窗口正在关闭，忽略即可
        }
    }

    public void SetStatus(bool connected, string status)
    {
        Post(() =>
        {
            if (IsDisposed) return;
            _status.Text = connected ? $"● 正在被远程控制 · {status}" : $"○ 远程协助 · {status}";
            _status.ForeColor = connected ? Color.FromArgb(110, 231, 183) : Color.White;
            BackColor = connected ? Color.FromArgb(120, 40, 40) : Color.FromArgb(16, 24, 38);
        });
    }

    public void AppendLog(string message)
    {
        Post(() =>
        {
            if (IsDisposed) return;
            _log.AppendText($"[{DateTime.Now:HH:mm:ss}] {message}\r\n");
            if (_log.TextLength > 8000) _log.Clear();
        });
    }
}
