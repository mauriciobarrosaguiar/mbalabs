"""Launch the remote connector without secrets in files, arguments or logs."""
import os
import runpy
from pathlib import Path
from protected_config import load

if __name__=="__main__":
    config=load()
    if config.get("GEOMAP_REMOTE_ENABLE")!="yes":raise SystemExit("Remote connector disabled")
    os.environ.update(config)
    runpy.run_path(str(Path(__file__).with_name("agent.py")),run_name="__main__")
