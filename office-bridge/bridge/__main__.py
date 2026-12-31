"""Launch one private server from a terminal."""

import os
import sys
from pathlib import Path

import uvicorn

from .app import ROOT, create_app


def sign_in(home, port):
    if not (home / "token").is_file():
        raise SystemExit("Start Office Bridge first with ./office")
    token = (home / "token").read_text().strip()
    print(
        f"Private sign-in link (keep it to yourself)\nhttp://127.0.0.1:{port}/#{token}",
        flush=True,
    )


def main():
    os.umask(0o077)
    port = int(os.getenv("BRIDGE_PORT", "8765"))
    if not 1 <= port <= 65535:
        raise SystemExit("BRIDGE_PORT must be between 1 and 65535.")
    home = Path(os.getenv("BRIDGE_HOME") or ROOT / "var").expanduser()
    command = sys.argv[1] if len(sys.argv) > 1 else "serve"
    if command == "login":
        sign_in(home, port)
    elif command == "serve":
        app = create_app(home, port, demo=os.environ.get("BRIDGE_DEMO", "1") != "0")
        config = uvicorn.Config(
            app, host="127.0.0.1", port=port, access_log=False, proxy_headers=False
        )
        with config.bind_socket() as listener:
            if sys.stdout.isatty():
                sign_in(home, port)
            else:
                print(
                    "Run ./office login in a private terminal to sign in.", flush=True
                )
            uvicorn.Server(config).run(sockets=[listener])
    else:
        raise SystemExit("Usage: ./office [serve|login|test|setup]")


if __name__ == "__main__":
    main()
