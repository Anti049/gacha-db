"""Dev-only sign-in from a terminal. With no geetest_solver, genshin.py opens a local page on port 5000 where
you solve the captcha yourself; email codes are read from the console. Prints the cookies as JSON for the
worker's import command:

    uv run python -m sidecar.login_cli | bun ../../apps/worker/src/cli.ts import-hoyolab

Never commit or paste that output anywhere.
"""

import asyncio
import getpass
import json
import sys

import genshin


async def main() -> None:
    email = input("HoYoLAB email: ")
    password = getpass.getpass("Password: ")
    result = await genshin.Client().login_with_app_password(email, password)
    cookies = {k: str(v) for k, v in result.to_dict().items() if v}
    cookies.update(await genshin.fetch_cookie_with_stoken_v2(cookies, token_types=[2, 4]))
    # Prompts went to stderr-style input; only the JSON goes to stdout so it can be piped.
    sys.stdout.write(json.dumps(cookies) + "\n")


if __name__ == "__main__":
    asyncio.run(main())
