"""Launch the local page or configure a model for this process only."""

import argparse
import getpass
from http.client import HTTPConnection, HTTPException
import json
import sys
import warnings
import webbrowser

import server


PORT = 8765
ADDRESS = f"http://127.0.0.1:{PORT}/"


def running():
    """Probe the fixed local origin only. Ignore redirects and other applications."""
    client = HTTPConnection("127.0.0.1", PORT, timeout=1.5)
    try:
        client.request("GET", "/api/status")
        reply = client.getresponse()
        if reply.status != 200 or reply.headers.get_content_type() != "application/json":
            return False
        data = json.loads(reply.read(4096))
        return (isinstance(data, dict) and isinstance(data.get("ai"), bool) and
                isinstance(data.get("provider"), str) and isinstance(data.get("model"), str))
    except (OSError, HTTPException, ValueError, RecursionError):
        return False
    finally:
        client.close()


def configure():
    print("本次运行临时接入模型。关闭服务后配置失效，密钥不会写入文件。")
    print("1  DeepSeek    2  本机 Ollama    3  其他兼容 Chat Completions 的服务")
    mode = input("选择服务 [1]  ").strip() or "1"
    if mode not in ("1", "2", "3"):
        raise ValueError("请选择 1、2 或 3。")
    default = {"1": "https://api.deepseek.com", "2": "http://127.0.0.1:11434/v1", "3": ""}[mode]
    hint = f" [{default}]" if default else "（请包含服务所需的 /v1 等前缀）"
    base = (input("服务根地址" + hint + "  ").strip() or default).rstrip("/")
    if base.endswith("/chat/completions"):
        base = base[:-len("/chat/completions")]
    settings = {"ZHIYU_BASE_URL": base}
    preview = server.AIConfig(settings)
    if not base or not preview.provider:
        raise ValueError("服务地址无效。外部地址需使用 HTTPS，地址中请勿填写密钥或参数。")
    if mode == "2" and not preview.local:
        raise ValueError("本机 Ollama 请使用 localhost 或 127.0.0.1。")
    default_model = "deepseek-flash" if mode == "1" else ""
    hint = f" [{default_model}]" if default_model else "（请填写服务中实际可用的模型名）"
    settings["ZHIYU_MODEL"] = input("模型名" + hint + "  ").strip() or default_model
    if not settings["ZHIYU_MODEL"]:
        raise ValueError("请填写模型名。")
    if mode != "2":
        print(f"使用 AI 功能时，相关内容将发送给 {preview.provider}。云服务可能产生费用。")
        with warnings.catch_warnings():
            # getpass normally falls back to echoing on unsupported terminals. Fail closed.
            warnings.simplefilter("error", getpass.GetPassWarning)
            hint = "（不回显，本机服务可留空）" if preview.local else "（不回显）"
            settings["ZHIYU_API_KEY"] = getpass.getpass("API 密钥" + hint + "  ").strip()
    config = server.AIConfig(settings)
    if not config.enabled:
        raise ValueError("外部模型需要 API 密钥。无需模型时，请直接运行「启动知屿」。")
    return config


def main(argv=None):
    parser = argparse.ArgumentParser(description="启动知屿")
    parser.add_argument("--configure", action="store_true", help="为本次运行临时配置模型")
    args = parser.parse_args(argv)
    if running():
        if args.configure:
            print("知屿已在运行。请先在原服务窗口按 Ctrl+C 关闭服务，再重新运行「接入模型」。")
            return 1
        print(f"知屿已启动  {ADDRESS}")
        try:
            return 0 if webbrowser.open(ADDRESS) else 1
        except (OSError, webbrowser.Error):
            print("请复制上方地址，在浏览器中打开。")
            return 1
    try:
        config = configure() if args.configure else server.AIConfig()
    except (EOFError, KeyboardInterrupt):
        print("\n已取消。")
        return 1
    except getpass.GetPassWarning:
        print("当前终端不支持隐藏输入。请在系统终端中运行 python launch.py --configure。")
        return 1
    except ValueError as exc:
        print(str(exc))
        return 1
    try:
        service = server.create_server(PORT, config)
    except OSError:
        print(f"本机端口 {PORT} 不可用。请先关闭原有服务，再试一次。")
        return 1
    if config.enabled:
        print(f"模型已配置，首次使用 AI 功能时连接 {config.provider}。")
    server.serve(service, open_browser=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
