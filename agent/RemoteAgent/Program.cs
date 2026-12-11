using System.Windows.Forms;

namespace RemoteAgent;

internal static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();

        var config = AgentConfig.Load();

        // 命令行参数（便于脚本化部署）：
        //   -ServerUrl https://IP:7909  -Code EN-xxxxxx  -AllowExec  -Fps 8  -NoOverlay
        for (int i = 0; i < args.Length; i++)
        {
            switch (args[i].ToLowerInvariant())
            {
                case "-serverurl" when i + 1 < args.Length:
                    config.ServerUrl = args[++i];
                    break;
                case "-code" when i + 1 < args.Length:
                    config.EnrollmentCode = args[++i];
                    break;
                case "-allowexec":
                    config.AllowExec = true;
                    break;
                case "-fps" when i + 1 < args.Length && int.TryParse(args[++i], out var fps):
                    config.Fps = Math.Clamp(fps, 1, 30);
                    break;
                case "-nooverlay":
                    config.ShowOverlay = false;
                    break;
            }
        }

        if (string.IsNullOrWhiteSpace(config.EnrollmentCode))
        {
            MessageBox.Show(
                "尚未配置设备接入码。请在控制台“设备”页面复制接入码（形如 EN-310011），再用 -Code 参数启动或在配置窗口中填写。",
                "远程协助 Agent",
                MessageBoxButtons.OK,
                MessageBoxIcon.Warning);
        }
        config.Save();
        Application.Run(new TrayApp(config));
    }
}
