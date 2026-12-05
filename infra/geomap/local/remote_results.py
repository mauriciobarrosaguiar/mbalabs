"""Verified delivery of the existing local ZIP, without storing cloud credentials."""
import hashlib, http.client, re
from urllib.parse import urlsplit
import automatic_jobs as local
import remote_intake as intake

MAX=1073741824
def validate_url(url,host,job,digest):
    if not isinstance(url,str) or not intake.HOST.fullmatch(host):raise ValueError("Invalid result URL")
    u=urlsplit(url)
    if u.scheme!="https" or u.netloc!=host or u.path!=f"/mba-geomap/remote/{job}/results/{digest}.zip" or not u.query or u.fragment:
        raise ValueError("Unexpected result URL")
    return u
def transfer(url,method,host,job,digest,size,file=None):
    u=validate_url(url,host,job,digest)
    c=http.client.HTTPSConnection(host,timeout=60)
    try:
        path=u.path+"?"+u.query
        if method=="PUT":
            with file.open("rb") as f:c.request("PUT",path,body=f,headers={"Content-Length":str(size),"Content-Type":"application/zip"})
            r=c.getresponse()
            if r.status not in (200,201,204):raise RuntimeError("Result upload failed")
            r.read(65536)
        else:
            c.request("GET",path)
            r=c.getresponse()
            if r.status!=200 or r.getheader("Content-Length")!=str(size):raise RuntimeError("Result readback failed")
            sha=hashlib.sha256();remaining=size
            while remaining:
                b=r.read(min(remaining,1024*1024))
                if not b:raise RuntimeError("Incomplete result")
                sha.update(b);remaining-=len(b)
            if r.read(1) or sha.hexdigest()!=digest:raise RuntimeError("Result checksum mismatch")
    finally:c.close()
def publish(queue,host,job,lease,state,*,transport=transfer):
    bundles=[p for p in state.get("products",[]) if p.get("path","").endswith("/Resultados-GeoMap.zip")]
    if len(bundles)!=1:raise ValueError("Unique verified ZIP required")
    item=bundles[0];size=item.get("bytes");digest=item.get("sha256")
    if type(size) is not int or not 1<=size<=MAX or not isinstance(digest,str) or not intake.SHA.fullmatch(digest):raise ValueError("Result exceeds remote limit or invalid manifest")
    file=local.product(job,item["path"])
    if local.file_hash(file)!=digest:raise ValueError("Result altered")
    fields=dict(job=job,lease=lease,bytes=size,sha=digest)
    links=queue.call("result_reserve",**fields)
    if links.get("ok") is not True:raise RuntimeError("Result reservation refused")
    validate_url(links.get("put"),host,job,digest);validate_url(links.get("get"),host,job,digest)
    transport(links["put"],"PUT",host,job,digest,size,file)
    links=queue.call("result_reserve",**fields)
    if links.get("ok") is not True:raise RuntimeError("Result readback reservation refused")
    transport(links["get"],"GET",host,job,digest,size)
    if queue.call("result_publish",**fields,partial=state["state"]=="partial").get("ok") is not True:raise RuntimeError("Publication not confirmed")
    return "available_partial" if state["state"]=="partial" else "available"
