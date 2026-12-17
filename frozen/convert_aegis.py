"""Convert the pinned AEGIS Qwen3.5 LoRA export to llama.cpp GGUF on a little-endian machine."""
import hashlib, json
from pathlib import Path
import gguf
import numpy as np

data = Path('adapter_model.safetensors').read_bytes()
if hashlib.sha256(data).hexdigest() != '2babe34b3047fb469efb7b20cdad5df6f07b075eb9a8ac2ade6ba6ef65280e6a':
    raise ValueError('Expected the published AEGIS adapter, revision d039642f')
end = 8 + int.from_bytes(data[:8], 'little')
header = json.loads(data[8:end])
writer = gguf.GGUFWriter('aegis.gguf', 'qwen35')
writer.add_type('adapter')
writer.add_string('adapter.type', 'lora')
writer.add_float32('adapter.lora.alpha', 64.0)
for key, spec in header.items():
    if key == '__metadata__':
        continue
    layer, group, proj, side, _ = key.split('.')[-5:]
    name = ('ffn_' if group == 'mlp' else 'attn_') + proj.replace('o_proj','output').replace('_proj','')
    start, stop = spec['data_offsets']
    assert spec['dtype'] == 'F32'
    tensor = np.frombuffer(data[end+start:end+stop], dtype='<f4').reshape(spec['shape'])
    writer.add_tensor(f'blk.{layer}.{name}.weight.{side.lower()}', tensor)
writer.write_header_to_file()
writer.write_kv_data_to_file()
writer.write_tensors_to_file()
writer.close()
