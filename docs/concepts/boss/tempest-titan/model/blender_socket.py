# Tiny client for the blender-mcp add-on socket (127.0.1.1:9876). Usage: blender_socket.py info | run file.py | shot out.png [size]
import json,socket,sys
def call(t,params):
    s=socket.create_connection(("127.0.1.1",9876),timeout=600)
    s.sendall(json.dumps({"type":t,"params":params}).encode())
    buf=b""
    while True:
        c=s.recv(65536)
        if not c: break
        buf+=c
        try: return json.loads(buf)
        except ValueError: continue
    return json.loads(buf)
a=sys.argv[1]
if a=="info": r=call("get_scene_info",{})
elif a=="run": r=call("execute_code",{"code":open(sys.argv[2]).read()})
elif a=="shot": r=call("get_viewport_screenshot",{"filepath":sys.argv[2],"max_size":int(sys.argv[3]) if len(sys.argv)>3 else 1000,"format":"png"})
print(json.dumps(r,indent=1)[:6000])
