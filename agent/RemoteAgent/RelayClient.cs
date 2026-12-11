using System.Net.WebSockets;
using System.Text;
using System.Text.Json;

namespace RemoteAgent;

/// <summary>
/// 与服务端 WebSocket 中继通信：上报画面、接收并执行命令。
/// 只处理服务端下发的白名单指令；命令执行受 AllowExec 开关控制。
/// </summary>
internal sealed class RelayClient : IDisposable
{
    readonly AgentConfig _config;
    readonly Action<string> _log;
    readonly Action<bool, string> _onConnection;
    ClientWebSocket? _ws;
    CancellationTokenSource? _cts;
    Task? _receiveTask;
    Task? _captureTask;
    bool _disposed;
    bool _connected;
    bool _authFailed;
    int _frameSeq;

    public RelayClient(AgentConfig config, Action<string> log, Action<bool, string> onConnection)
    {
        _config = config;
        _log = log;
        _onConnection = onConnection;
    }

    public bool Connected => _connected && _ws?.State == WebSocketState.Open;

    public async Task StartAsync()
    {
        _authFailed = false;
        _cts = new CancellationTokenSource();
        await ConnectLoopAsync(_cts.Token);
    }

    async Task ConnectLoopAsync(CancellationToken token)
    {
        while (!token.IsCancellationRequested && !_disposed && !_authFailed)
        {
            try
            {
                await ConnectOnceAsync(token);
            }
            catch (OperationCanceledException) { break; }
            catch (Exception ex)
            {
                _log($"连接异常：{ex.Message}");
            }

            if (_authFailed)
            {
                _log("接入码无效，已停止重试。请核对设备接入码后重新连接。");
                break;
            }

            SetConnected(false, "断线，5 秒后重连");
            if (token.IsCancellationRequested) break;
            try { await Task.Delay(5000, token); }
            catch (OperationCanceledException) { break; }
        }
    }

    async Task ConnectOnceAsync(CancellationToken token)
    {
        _ws?.Dispose();
        _ws = new ClientWebSocket();
        // 自签证书内网环境：跳过证书校验（仅用于内网原型，生产应导入证书）
        _ws.Options.RemoteCertificateValidationCallback = (_, _, _, _) => true;
        _ws.Options.KeepAliveInterval = TimeSpan.FromSeconds(20);

        _log($"正在连接 {_config.ServerUrl} ...");
                var wsUrl = _config.WebSocketUrl;
                _log($"正在连接 {wsUrl} ...");
                await _ws.ConnectAsync(new Uri(wsUrl), token);

        SetConnected(true, "已连接，等待管理员接入");
        _log("已连接到中继服务");

        using var linked = CancellationTokenSource.CreateLinkedTokenSource(token);
        _receiveTask = ReceiveLoopAsync(linked.Token);
        _captureTask = CaptureLoopAsync(linked.Token);

        await Task.WhenAny(_receiveTask, _captureTask);
        linked.Cancel();
        try { await Task.WhenAll(_receiveTask, _captureTask); }
        catch (OperationCanceledException) { }
        catch (Exception ex) { _log($"会话结束：{ex.Message}"); }
    }

    async Task CaptureLoopAsync(CancellationToken token)
    {
        int interval = Math.Max(50, 1000 / Math.Max(1, _config.Fps));
        while (!token.IsCancellationRequested && _ws?.State == WebSocketState.Open)
        {
            var sw = System.Diagnostics.Stopwatch.StartNew();
            try
            {
                var jpeg = ScreenCapture.CaptureJpeg(
                    out int w, out int h, _config.MaxWidth, _config.Quality);

                // 帧格式：4 字节小端宽度 + 4 字节小端高度 + JPEG 二进制
                var header = new byte[8];
                BitConverter.GetBytes(w).CopyTo(header, 0);
                BitConverter.GetBytes(h).CopyTo(header, 4);
                var payload = new byte[header.Length + jpeg.Length];
                header.CopyTo(payload, 0);
                jpeg.CopyTo(payload, header.Length);

                await _ws.SendAsync(
                    new ArraySegment<byte>(payload),
                    WebSocketMessageType.Binary,
                    endOfMessage: true,
                    token);
                _frameSeq++;
            }
            catch (OperationCanceledException) { break; }
            catch (Exception ex)
            {
                _log($"截屏失败：{ex.Message}");
                break;
            }

            sw.Stop();
            int wait = interval - (int)sw.ElapsedMilliseconds;
            if (wait > 0)
            {
                try { await Task.Delay(wait, token); }
                catch (OperationCanceledException) { break; }
            }
        }
    }

    async Task ReceiveLoopAsync(CancellationToken token)
    {
        var buffer = new byte[64 * 1024];
        while (!token.IsCancellationRequested && _ws?.State == WebSocketState.Open)
        {
            using var ms = new MemoryStream();
            WebSocketReceiveResult result;
            do
            {
                result = await _ws.ReceiveAsync(new ArraySegment<byte>(buffer), token);
                if (result.MessageType == WebSocketMessageType.Close)
                {
                    _log($"服务端关闭了连接：{result.CloseStatusDescription ?? result.CloseStatus.ToString()}");
                    return;
                }
                ms.Write(buffer, 0, result.Count);
            } while (!result.EndOfMessage);

            if (result.MessageType != WebSocketMessageType.Text) continue;

            string text = Encoding.UTF8.GetString(ms.ToArray());
            HandleMessage(text);
        }
    }

    void HandleMessage(string text)
    {
        try
        {
            using var doc = JsonDocument.Parse(text);
            var root = doc.RootElement;
            string type = root.GetProperty("type").GetString() ?? "";
            string id = root.TryGetProperty("id", out var idEl) ? idEl.GetString() ?? "" : "";

            switch (type)
            {
                case "welcome":
                    _log("已通过鉴权，进入房间");
                    SendAck(id, true, "Agent 就绪");
                    break;

                case "presence":
                    int admins = root.TryGetProperty("adminCount", out var ac) ? ac.GetInt32() : 0;
                    SetConnected(_connected, admins > 0 ? "管理员已接入，正在远程控制" : "已连接（等待管理员接入）");
                    break;

                case "ping":
                    SendJson(new { type = "pong", id });
                    break;

                case "screen_request":
                    SendAck(id, true, "截图持续推送中");
                    break;

                case "mouse_click":
                case "mouse_move":
                case "mouse_down":
                case "mouse_up":
                case "wheel":
                    ExecuteMouse(root, id);
                    break;

                case "key_input":
                    var inputText = root.TryGetProperty("text", out var tEl) ? tEl.GetString() ?? "" : "";
                    NativeInput.TypeText(inputText);
                    _log($"收到文本输入：{inputText.Length} 个字符");
                    SendAck(id, true, $"已输入 {inputText.Length} 个字符");
                    break;

                case "hotkey":
                    var keys = root.TryGetProperty("keys", out var kEl) ? kEl.GetString() ?? "" : "";
                    NativeInput.Hotkey(keys);
                    _log($"收到热键：{keys}");
                    SendAck(id, true, $"已发送热键 {keys}");
                    break;

                case "exec_command":
                    HandleExec(root, id);
                    break;

                case "error":
                    var msg = root.TryGetProperty("message", out var mEl) ? mEl.GetString() ?? "" : "";
                    _log($"服务端提示：{msg}");
                    // 接入码无效属于致命错误：停止重连，避免每 5 秒刷屏并误导用户
                    if (msg.Contains("无效") || msg.Contains("未绑定") || msg.Contains("unauthorized"))
                    {
                        _authFailed = true;
                        SetConnected(false, "接入码无效，请核对后重连");
                    }
                    break;

                default:
                    SendAck(id, false, $"未知指令：{type}");
                    break;
            }
        }
        catch (Exception ex)
        {
            _log($"处理消息失败：{ex.Message}");
        }
    }

    void ExecuteMouse(JsonElement root, string id)
    {
        string type = root.GetProperty("type").GetString() ?? "";
        int screenW = root.TryGetProperty("screenWidth", out var wEl) ? wEl.GetInt32() : NativeInput.GetScreenSize().width;
        int screenH = root.TryGetProperty("screenHeight", out var hEl) ? hEl.GetInt32() : NativeInput.GetScreenSize().height;
        int x = root.TryGetProperty("x", out var xEl) ? xEl.GetInt32() : 0;
        int y = root.TryGetProperty("y", out var yEl) ? yEl.GetInt32() : 0;
        string button = root.TryGetProperty("button", out var bEl) ? bEl.GetString() ?? "left" : "left";

        switch (type)
        {
            case "mouse_move":
                NativeInput.MoveMouse(x, y, screenW, screenH);
                break;
            case "mouse_click":
                NativeInput.MoveMouse(x, y, screenW, screenH);
                NativeInput.Click(button);
                break;
            case "mouse_down":
                NativeInput.MouseDown(button);
                break;
            case "mouse_up":
                NativeInput.MouseUp(button);
                break;
            case "wheel":
                int delta = root.TryGetProperty("delta", out var dEl) ? dEl.GetInt32() : 0;
                NativeInput.Wheel(delta);
                break;
        }
            _log($"收到鼠标操作：{type} ({x},{y}) / {screenW}x{screenH}");
            SendAck(id, true, "已执行鼠标操作");
    }

    void HandleExec(JsonElement root, string id)
    {
        if (!_config.AllowExec)
        {
            SendAck(id, false, "命令执行未启用（启动 Agent 时需加 -AllowExec）");
            return;
        }

        var command = root.TryGetProperty("command", out var cEl) ? cEl.GetString() ?? "" : "";
        if (string.IsNullOrWhiteSpace(command))
        {
            SendAck(id, false, "命令为空");
            return;
        }

        try
        {
            var psi = new System.Diagnostics.ProcessStartInfo("cmd.exe", "/c " + command)
            {
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true,
                StandardOutputEncoding = Encoding.UTF8,
            };
            using var proc = System.Diagnostics.Process.Start(psi);
            if (proc == null) { SendAck(id, false, "无法启动进程"); return; }
            string output = proc.StandardOutput.ReadToEnd();
            string err = proc.StandardError.ReadToEnd();
            proc.WaitForExit(15000);
            string result = (output + "\n" + err).Trim();
            if (result.Length > 4000) result = result[..4000] + "\n...(截断)";
            SendAck(id, true, result);
        }
        catch (Exception ex)
        {
            SendAck(id, false, $"命令执行失败：{ex.Message}");
        }
    }

    void SendAck(string id, bool ok, string message) =>
        SendJson(new { type = "ack", id, ok, message });

    void SendJson(object obj)
    {
        if (_ws?.State != WebSocketState.Open) return;
        try
        {
            var data = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(obj));
            _ws.SendAsync(new ArraySegment<byte>(data), WebSocketMessageType.Text, true, CancellationToken.None)
                .GetAwaiter().GetResult();
        }
        catch { /* 忽略发送失败 */ }
    }

    void SetConnected(bool connected, string status)
    {
        _connected = connected;
        _onConnection(connected, status);
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        _cts?.Cancel();
        try { _ws?.CloseAsync(WebSocketCloseStatus.NormalClosure, "exit", CancellationToken.None).GetAwaiter().GetResult(); }
        catch { /* ignore */ }
        _ws?.Dispose();
        _cts?.Dispose();
    }
}
