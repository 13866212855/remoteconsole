using System.Runtime.InteropServices;

namespace RemoteAgent;

/// <summary>
/// 通过 Windows SendInput API 注入鼠标/键盘事件。
/// 这是远程控制的系统级能力，仅在操作员明确启动 Agent 后生效。
/// </summary>
internal static class NativeInput
{
    const uint INPUT_MOUSE = 0;
    const uint INPUT_KEYBOARD = 1;

    const uint MOUSEEVENTF_MOVE = 0x0001;
    const uint MOUSEEVENTF_ABSOLUTE = 0x8000;
    const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    const uint MOUSEEVENTF_LEFTUP = 0x0004;
    const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
    const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
    const uint MOUSEEVENTF_WHEEL = 0x0800;

    const uint KEYEVENTF_KEYUP = 0x0002;
    const uint KEYEVENTF_EXTENDEDKEY = 0x0001;

    [StructLayout(LayoutKind.Sequential)]
    struct INPUT
    {
        public uint type;
        public InputUnion U;
    }

    [StructLayout(LayoutKind.Explicit)]
    struct InputUnion
    {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct MOUSEINPUT
    {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct KEYBDINPUT
    {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [DllImport("user32.dll", SetLastError = true)]
    static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    [DllImport("user32.dll")]
    static extern int GetSystemMetrics(int nIndex);

    const int SM_CXSCREEN = 0;
    const int SM_CYSCREEN = 1;

    static INPUT Mouse(uint flags, int dx = 0, int dy = 0, int wheel = 0) => new()
    {
        type = INPUT_MOUSE,
        U = new InputUnion
        {
            mi = new MOUSEINPUT
            {
                dx = dx,
                dy = dy,
                mouseData = wheel == 0 ? 0 : unchecked((uint)wheel),
                dwFlags = flags,
            },
        },
    };

    static INPUT Key(ushort vk, bool up, bool extended = false) => new()
    {
        type = INPUT_KEYBOARD,
        U = new InputUnion
        {
            ki = new KEYBDINPUT
            {
                wVk = vk,
                dwFlags = (up ? KEYEVENTF_KEYUP : 0) | (extended ? KEYEVENTF_EXTENDEDKEY : 0),
            },
        },
    };

    static void Send(params INPUT[] inputs)
    {
        if (inputs.Length == 0) return;
        SendInput((uint)inputs.Length, inputs, Marshal.SizeOf<INPUT>());
    }

    public static (int width, int height) GetScreenSize() =>
        (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN));

    /// <summary>按绝对坐标移动鼠标（基于逻辑屏幕 0..65535 映射）。</summary>
    public static void MoveMouse(int x, int y, int screenWidth, int screenHeight)
    {
        int sx = GetSystemMetrics(SM_CXSCREEN);
        int sy = GetSystemMetrics(SM_CYSCREEN);
        int ax = (int)Math.Round(x / (double)Math.Max(1, screenWidth) * (sx - 1));
        int ay = (int)Math.Round(y / (double)Math.Max(1, screenHeight) * (sy - 1));
        int nx = (int)Math.Round(ax / (double)Math.Max(1, sx - 1) * 65535.0);
        int ny = (int)Math.Round(ay / (double)Math.Max(1, sy - 1) * 65535.0);
        Send(Mouse(MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE, nx, ny));
    }

    public static void Click(string button = "left")
    {
        var (down, up) = button switch
        {
            "right" => (MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP),
            "middle" => (MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP),
            _ => (MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP),
        };
        Send(Mouse(down), Mouse(up));
    }

    public static void MouseDown(string button = "left")
    {
        var flag = button switch
        {
            "right" => MOUSEEVENTF_RIGHTDOWN,
            "middle" => MOUSEEVENTF_MIDDLEDOWN,
            _ => MOUSEEVENTF_LEFTDOWN,
        };
        Send(Mouse(flag));
    }

    public static void MouseUp(string button = "left")
    {
        var flag = button switch
        {
            "right" => MOUSEEVENTF_RIGHTUP,
            "middle" => MOUSEEVENTF_MIDDLEUP,
            _ => MOUSEEVENTF_LEFTUP,
        };
        Send(Mouse(flag));
    }

    public static void Wheel(int delta) => Send(Mouse(MOUSEEVENTF_WHEEL, wheel: delta));

    /// <summary>输入文本：逐字符通过 Unicode 键注入，兼容中文。</summary>
    public static void TypeText(string text)
    {
        foreach (char c in text)
        {
            if (c == '\n')
            {
                PressKey(Vk.Enter);
                continue;
            }
            // KEYEVENTF_UNICODE = 0x0004
            Send(new INPUT
            {
                type = INPUT_KEYBOARD,
                U = new InputUnion { ki = new KEYBDINPUT { wScan = c, dwFlags = 0x0004 } },
            });
            Send(new INPUT
            {
                type = INPUT_KEYBOARD,
                U = new InputUnion { ki = new KEYBDINPUT { wScan = c, dwFlags = 0x0004 | KEYEVENTF_KEYUP } },
            });
        }
    }

    public static void PressKey(ushort vk) => Send(Key(vk, false), Key(vk, true));

    public static void Hotkey(string combo)
    {
        // 支持 "ctrl+c"、"alt+tab"、"win"、"enter"、"esc" 等
        var parts = combo.ToLowerInvariant().Split('+', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (parts.Length == 0) return;

        ushort Map(string p) => p switch
        {
            "ctrl" or "control" => Vk.Ctrl,
            "alt" => Vk.Alt,
            "shift" => Vk.Shift,
            "win" or "super" => Vk.LWin,
            "enter" or "return" => Vk.Enter,
            "esc" or "escape" => Vk.Esc,
            "tab" => Vk.Tab,
            "space" => Vk.Space,
            "backspace" => Vk.Backspace,
            "delete" or "del" => Vk.Delete,
            "up" => Vk.Up,
            "down" => Vk.Down,
            "left" => Vk.Left,
            "right" => Vk.Right,
            _ => ushort.TryParse(p, out var n) ? n : (ushort)0,
        };

        var mods = parts.Take(parts.Length - 1).Select(Map).Where(v => v != 0).ToArray();
        var main = Map(parts[^1]);
        if (main == 0) return;

        foreach (var m in mods) Send(Key(m, false));
        Send(Key(main, false));
        Send(Key(main, true));
        foreach (var m in mods.Reverse()) Send(Key(m, true));
    }
}

/// <summary>常用虚拟键码</summary>
internal static class Vk
{
    public const ushort Ctrl = 0x11;
    public const ushort Alt = 0x12;
    public const ushort Shift = 0x10;
    public const ushort LWin = 0x5B;
    public const ushort Enter = 0x0D;
    public const ushort Esc = 0x1B;
    public const ushort Tab = 0x09;
    public const ushort Space = 0x20;
    public const ushort Backspace = 0x08;
    public const ushort Delete = 0x2E;
    public const ushort Up = 0x26;
    public const ushort Down = 0x28;
    public const ushort Left = 0x25;
    public const ushort Right = 0x27;
}
