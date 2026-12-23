#!/usr/bin/env python3
"""Converte o PiSA-SR (difusão de 1 passo p/ super-resolução) para ONNX fp16.

Uso:
    python scripts/convert-pisa.py [PASTA_DESTINO]

Sem argumento, escreve na pasta de modelos do TelhadoMage conforme o SO:
  Linux   ~/.config/telhado-mage/models/pisa/
  Windows %APPDATA%\\TelhadoMage\\models\\pisa\\
  macOS   ~/Library/Application Support/TelhadoMage/models/pisa/

Baixa os pesos originais da HuggingFace (PiSA-SR unet_full + SD 2.1 base
p/ o VAE) e exporta três grafos com entrada/saída fp32 e pesos fp16
(o binding Node não entrega tensor fp16 direto ao runtime):
  pisa-vae-enc.onnx (~68 MB), pisa-unet.onnx (~1,73 GB), pisa-vae-dec.onnx (~99 MB)

Requisitos: Python 3.10+, torch, diffusers, transformers, onnxscript.
Ex.:  pip install torch --index-url https://download.pytorch.org/whl/cpu \
      pip install diffusers transformers onnxscript safetensors
"""
import hashlib
import os
import sys


def default_dest():
    if sys.platform.startswith('win'):
        base = os.environ.get('APPDATA', os.path.expanduser('~'))
        return os.path.join(base, 'TelhadoMage', 'models', 'pisa')
    if sys.platform == 'darwin':
        return os.path.expanduser('~/Library/Application Support/TelhadoMage/models/pisa')
    return os.path.expanduser('~/.config/telhado-mage/models/pisa')


OUT = sys.argv[1] if len(sys.argv) > 1 else default_dest()
os.makedirs(OUT, exist_ok=True)

import torch
from diffusers import AutoencoderKL, UNet2DConditionModel
from transformers import AutoTokenizer, CLIPTextModel

BASE = 'Manojb/stable-diffusion-2-1-base'      # espelho público do SD 2.1 base (VAE + CLIP)
REPO = 'ndtran0101/pisa-sr-diffusers'          # repack do PiSA-SR (unet_full)
dt = torch.float16

vae = AutoencoderKL.from_pretrained(BASE, subfolder='vae', torch_dtype=dt).eval()
unet = UNet2DConditionModel.from_pretrained(REPO, subfolder='unet_full', torch_dtype=dt).eval()

# Embedding do prompt vazio (o pipeline PiSA roda com prompt "") — vai embutido no grafo da UNet.
tok = AutoTokenizer.from_pretrained(BASE, subfolder='tokenizer')
te = CLIPTextModel.from_pretrained(BASE, subfolder='text_encoder', torch_dtype=dt).eval()
with torch.no_grad():
    ids = tok('', max_length=tok.model_max_length, padding='max_length',
              truncation=True, return_tensors='pt').input_ids
    emb = te(ids)[0][0]


class VaeEnc(torch.nn.Module):
    def __init__(self, vae):
        super().__init__(); self.vae = vae
    def forward(self, x):
        # mode() (média) em vez de sample(): determinístico.
        z = self.vae.encode(x.half()).latent_dist.mode() * self.vae.config.scaling_factor
        return z.float()


class VaeDec(torch.nn.Module):
    def __init__(self, vae):
        super().__init__(); self.vae = vae
    def forward(self, z):
        return self.vae.decode((z / self.vae.config.scaling_factor).half()).sample.float()


class UnetStep(torch.nn.Module):
    def __init__(self, unet, emb):
        super().__init__(); self.unet = unet; self.register_buffer('emb', emb)
    def forward(self, z):
        t = torch.ones([1], dtype=torch.long, device=z.device)
        return self.unet(z.half(), t, encoder_hidden_states=self.emb.unsqueeze(0)).sample.float()


def dump(mod, name, dummy):
    path = os.path.join(OUT, name)
    torch.onnx.export(mod, dummy, path, input_names=['input'], output_names=['output'],
                      dynamic_axes={'input': {0: 'batch', 2: 'h', 3: 'w'},
                                    'output': {0: 'batch', 2: 'h', 3: 'w'}},
                      opset_version=17, do_constant_folding=True, dynamo=False)
    h = hashlib.sha256(open(path, 'rb').read()).hexdigest()
    print(f'{name}: {os.path.getsize(path)/1e6:.1f} MB sha256={h}')


with torch.no_grad():
    # Dummy pequeno: os eixos h/w são dinâmicos, o trace não precisa ser em 512².
    dump(VaeEnc(vae), 'pisa-vae-enc.onnx', (torch.randn(1, 3, 64, 64),))
    dump(VaeDec(vae), 'pisa-vae-dec.onnx', (torch.randn(1, 4, 8, 8),))
    dump(UnetStep(unet, emb), 'pisa-unet.onnx', (torch.randn(1, 4, 8, 8),))
print(f'\nPronto. Arquivos em: {OUT}')
