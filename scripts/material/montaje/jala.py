import json,sys,urllib.request,os
repo,tag,dest=sys.argv[1:4]
A="application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json"
tok=json.load(urllib.request.urlopen(f"https://public.ecr.aws/token/?scope=repository:{repo}:pull&service=public.ecr.aws"))["token"]
def g(p,out=None):
    r=urllib.request.Request(f"https://public.ecr.aws/v2/{repo}/{p}",headers={"Authorization":"Bearer "+tok,"Accept":A})
    class H(urllib.request.HTTPRedirectHandler):
        def redirect_request(s,*a):
            n=super().redirect_request(*a); n.headers.pop("Authorization",None); return n
    d=urllib.request.build_opener(H).open(r,timeout=120)
    if out: 
        with open(out,"wb") as f:
            while b:=d.read(1<<20): f.write(b)
    else: return json.load(d)
if tag=="list": print(g("tags/list")["tags"][-40:]); sys.exit()
m=g("manifests/"+tag)
if "manifests" in m: m=g("manifests/"+[x for x in m["manifests"] if x["platform"]["architecture"]=="amd64"][0]["digest"])
for i,l in enumerate(m["layers"]): print(i,l["size"]); g("blobs/"+l["digest"],f"{dest}/{i}.tgz")
