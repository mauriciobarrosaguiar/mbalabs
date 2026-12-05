"""Windows user-scoped DPAPI storage for the authorized GeoMap connector."""
import ctypes
import json
import os
from pathlib import Path

class Blob(ctypes.Structure):
    _fields_=[("size",ctypes.c_ulong),("data",ctypes.POINTER(ctypes.c_ubyte))]

def location():
    return Path(os.environ["LOCALAPPDATA"])/"MBA-GeoMap"/"remote-060.dpapi"

def transform(raw,protect):
    if os.name!="nt":raise RuntimeError("Windows DPAPI required")
    buf=ctypes.create_string_buffer(raw)
    source=Blob(len(raw),ctypes.cast(buf,ctypes.POINTER(ctypes.c_ubyte)))
    target=Blob()
    api=ctypes.windll.crypt32
    if protect:
        ok=api.CryptProtectData(ctypes.byref(source),"MBA GeoMap remote",None,None,None,1,ctypes.byref(target))
    else:
        ok=api.CryptUnprotectData(ctypes.byref(source),None,None,None,None,1,ctypes.byref(target))
    if not ok:raise RuntimeError("Protected configuration unavailable")
    try:return ctypes.string_at(target.data,target.size)
    finally:ctypes.windll.kernel32.LocalFree(target.data)

def save(config):
    path=location();path.parent.mkdir(parents=True,exist_ok=True)
    temp=path.with_suffix(".tmp")
    temp.write_bytes(transform(json.dumps(config).encode(),True));temp.replace(path)

def load():
    data=json.loads(transform(location().read_bytes(),False))
    if not isinstance(data,dict) or any(not isinstance(k,str) or not isinstance(v,str) for k,v in data.items()):raise ValueError("Invalid protected configuration")
    return data
