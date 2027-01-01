import json
import urllib.request

for kind in ("models", "datasets"):
    try:
        url = f"https://huggingface.co/api/{kind}/csukuangfj2/sherpa-onnx-libs/tree/main/android/aar"
        items = json.loads(urllib.request.urlopen(url, timeout=20).read().decode())
        dirs = sorted([x["path"] for x in items if x.get("type") == "directory"], reverse=True)
        for d in dirs:
            sub_url = f"https://huggingface.co/api/{kind}/csukuangfj2/sherpa-onnx-libs/tree/main/{d}"
            sub = json.loads(urllib.request.urlopen(sub_url, timeout=20).read().decode())
            aars = [x["path"] for x in sub if x["path"].endswith(".aar") and "static-link" not in x["path"]]
            if not aars:
                aars = [x["path"] for x in sub if x["path"].endswith(".aar")]
            if aars:
                base = "datasets/" if kind == "datasets" else ""
                print(f"https://huggingface.co/{base}csukuangfj2/sherpa-onnx-libs/resolve/main/{aars[0]}")
                raise SystemExit(0)
        root_aars = sorted(
            [x["path"] for x in items if x["path"].endswith(".aar") and "static-link" not in x["path"]],
            reverse=True,
        )
        if root_aars:
            base = "datasets/" if kind == "datasets" else ""
            print(f"https://huggingface.co/{base}csukuangfj2/sherpa-onnx-libs/resolve/main/{root_aars[0]}")
            raise SystemExit(0)
    except Exception:
        pass

raise SystemExit("Could not locate sherpa-onnx AAR URL")
