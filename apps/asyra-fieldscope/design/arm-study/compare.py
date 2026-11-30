"""Register the rendered arm to the selected view using two bearing landmarks."""
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

folder = Path(__file__).resolve().parent
ref = folder.parents[3] / 'docs/ai/apps/asyra-fieldscope/references/robot-components'
reference = Image.open(ref / '02-three-link-arm.png').convert('RGB').resize((900,600))
model = Image.open(folder / 'arm-oblique.png').convert('RGBA')
source = [complex(*p) for p in json.loads((folder / 'registration.json').read_text())]
# Centers of the visible shoulder and wrist caps in the 900 x 600 selected image.
target = [complex(58,201), complex(817,379)]
scale = (source[1]-source[0]) / (target[1]-target[0])
offset = source[0] - scale*target[0]
matrix = (scale.real, -scale.imag, offset.real, scale.imag, scale.real, offset.imag)
registered = model.transform(reference.size, Image.Transform.AFFINE, matrix, Image.Resampling.BICUBIC)
matte = registered.getchannel('A').point(lambda a: 255 if a>127 else 0)
contour = matte.filter(ImageFilter.FIND_EDGES).filter(ImageFilter.MaxFilter(3))
overlay = reference.copy()
overlay.paste((0,135,169),mask=contour)
panel = Image.new('RGB',(900,720),'white')
for y, im, label in [(0,reference,'Selected arm'), (240,registered,'Model at the same scale'),(480,overlay,'Model outline over reference')]:
    crop=im.crop((0,95,900,450))
    crop.thumbnail((900,210))
    panel.paste(crop,((900-crop.width)//2,y+26),crop if crop.mode=='RGBA' else None)
    ImageDraw.Draw(panel).text((40,y+5),label,fill=(30,37,41))
panel.save(folder/'comparison.png')
