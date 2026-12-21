"""Use the machine's Chrome or Playwright's Chromium. Software is explicitly opt-in."""
import os


async def launch(playwright, *args):
    flags = list(args)
    if os.getenv('SAILING_SOFTWARE') == '1':
        flags += ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader']
    return await playwright.chromium.launch(executable_path=os.getenv('CHROME_BIN'), args=flags)
