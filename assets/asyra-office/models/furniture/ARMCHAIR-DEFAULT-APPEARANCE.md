# Lounge Armchair - Default Appearance

Default appearance when no colour or material override is supplied:

| Region | Default material | sRGB base colour | Roughness | Metallic |
| --- | --- | --- | --- | --- |
| Continuous shell and padded apron | Orange microfiber | `#FB6106` | 0.80 | 0 |
| Separate cushion | Orange microfiber | `#DC5005` | 0.93 | 0 |
| Four turned feet | Stained wood | `#98715B` | 0.37 | 0 |

The Blender export resolves the material and component finishes in the
[furniture specification](furniture-model-spec.json). The cloth bake carries
pile, roll highlights and contact shading. The wooden feet share their grain map.
A colour override retains the
chosen material's other properties. An explicit material override can replace
the surface, without altering geometry or other instances. Do not sample the
reference's illumination or review face tones as additional default colours.
