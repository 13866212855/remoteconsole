using System.Windows.Forms;

namespace RemoteAgent;

/// <summary>首次运行/配置窗体：填写服务端地址、接入码与选项。</summary>
internal sealed class ConfigForm : Form
{
    readonly AgentConfig _config;
    readonly TextBox _server = new() { Dock = DockStyle.Fill, Text = "https://172.29.184.249:7909" };
    readonly TextBox _code = new() { Dock = DockStyle.Fill, PlaceholderText = "例如 EN-310011（区分大小写）" };
    readonly CheckBox _allowExec = new() { Text = "允许命令执行（更安全：默认关闭）", AutoSize = true };
    readonly CheckBox _overlay = new() { Text = "显示“正在被远程控制”悬浮提示", AutoSize = true, Checked = true };
    readonly NumericUpDown _fps = new() { Minimum = 1, Maximum = 30, Value = 8, Dock = DockStyle.Fill };
    readonly NumericUpDown _quality = new() { Minimum = 20, Maximum = 95, Value = 70, Dock = DockStyle.Fill };

    public ConfigForm(AgentConfig config)
    {
        _config = config;
        Text = "远程协助 Agent 配置";
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;
        Width = 520;
        Height = 380;

        _server.Text = config.ServerUrl;
        _code.Text = config.EnrollmentCode;
        _allowExec.Checked = config.AllowExec;
        _overlay.Checked = config.ShowOverlay;
        _fps.Value = Math.Max(1, Math.Min(30, config.Fps));
        _quality.Value = Math.Max(20, Math.Min(95, config.Quality));

        var table = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 2,
            RowCount = 6,
            Padding = new Padding(16),
            CellBorderStyle = TableLayoutPanelCellBorderStyle.None,
        };
        table.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 32));
        table.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 68));

        void AddRow(int row, string label, Control control, int height = 34)
        {
            table.RowStyles.Add(new RowStyle(SizeType.Absolute, height));
            table.Controls.Add(new Label { Text = label, Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleLeft }, 0, row);
            table.Controls.Add(control, 1, row);
        }

        AddRow(0, "服务端地址：", _server);
        AddRow(1, "设备接入码：", _code);
        AddRow(2, "画面帧率：", _fps);
        AddRow(3, "画质（越高越清晰）：", _quality);
        AddRow(4, "", _allowExec, 26);
        AddRow(5, "", _overlay, 26);

        var buttons = new FlowLayoutPanel
        {
            Dock = DockStyle.Bottom,
            FlowDirection = FlowDirection.RightToLeft,
            Height = 52,
            Padding = new Padding(0, 8, 16, 8),
        };
        var ok = new Button { Text = "保存并连接", DialogResult = DialogResult.OK, Width = 110, Height = 34 };
        var cancel = new Button { Text = "取消", DialogResult = DialogResult.Cancel, Width = 80, Height = 34 };
        buttons.Controls.Add(ok);
        buttons.Controls.Add(cancel);
        AcceptButton = ok;
        CancelButton = cancel;

        Controls.Add(table);
        Controls.Add(buttons);
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (DialogResult == DialogResult.OK)
        {
            var code = _code.Text.Trim();
            if (string.IsNullOrWhiteSpace(code))
            {
                MessageBox.Show("请填写设备接入码（在控制台“设备”页面查看）。", "提示", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                e.Cancel = true;
                return;
            }
            // 常见误填：把 6 位协助码/会话码当成设备接入码。设备接入码形如 EN-310011。
            if (!code.StartsWith("EN-", StringComparison.OrdinalIgnoreCase))
            {
                var confirm = MessageBox.Show(
                    $"接入码“{code}”不是以 EN- 开头。\n\n设备接入码形如 EN-310011，请在控制台“设备”页面复制；\n6 位数字（如协助码 819799）不能用于 Agent 连接。\n\n仍要保存吗？",
                    "请确认接入码",
                    MessageBoxButtons.YesNo,
                    MessageBoxIcon.Warning);
                if (confirm == DialogResult.No)
                {
                    e.Cancel = true;
                    return;
                }
            }
            _config.ServerUrl = _server.Text.Trim();
            _config.EnrollmentCode = _code.Text.Trim();
            _config.AllowExec = _allowExec.Checked;
            _config.ShowOverlay = _overlay.Checked;
            _config.Fps = (int)_fps.Value;
            _config.Quality = (long)_quality.Value;
        }
        base.OnFormClosing(e);
    }
}
