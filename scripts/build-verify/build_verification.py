import json, re, posixpath, zipfile, pathlib, urllib.request
from concurrent.futures import ThreadPoolExecutor
root=pathlib.Path(__file__).resolve().parent
z=zipfile.ZipFile(root/'Contracts.zip')
cache={}
def source(name):
    if name in cache: return cache[name]
    if name.startswith('@openzeppelin/contracts@'):
        version,path=name.split('@',2)[2].split('/',1)
        url=f'https://raw.githubusercontent.com/OpenZeppelin/openzeppelin-contracts/v{version}/contracts/{path}'
        with urllib.request.urlopen(url,timeout=30) as r: s=r.read().decode('utf-8')
    else: s=z.read(name).decode('utf-8')
    cache[name]=s
    return s
for name in z.namelist():
    if not name.endswith('.sol'): continue
    sources={}
    def add(key):
        if key in sources: return
        s=source(key); sources[key]={'content':s}
        for imp in re.findall(r"\bimport\s+(?:[^;]*?from\s+)?[\"']([^\"']+)[\"']\s*;",s):
            add(posixpath.normpath(posixpath.join(posixpath.dirname(key),imp)) if imp.startswith('.') else imp)
    add(name)
    data={'language':'Solidity','sources':sources,'settings':{'optimizer':{'enabled':False,'runs':200},'evmVersion':'paris','outputSelection':{'*':{'*':['abi','evm.bytecode','evm.deployedBytecode','metadata']}}}}
    target=root/(pathlib.Path(name).stem+'.verification.json'); target.write_text(json.dumps(data,indent=2),encoding='utf-8'); print(target.name,len(sources),'sources')
