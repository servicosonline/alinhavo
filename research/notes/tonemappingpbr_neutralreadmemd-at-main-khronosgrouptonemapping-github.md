---
title: ToneMapping/PBR_Neutral/README.md at main · KhronosGroup/ToneMapping · GitHub
id: tonemappingpbr_neutralreadmemd-at-main-khronosgrouptonemapping-github
tags:
- threejs-tecido-realismo-prova-8dc321
created: '2026-12-29T01:08:55.378072Z'
updated: '2026-12-29T01:14:00.883488Z'
source: https://github.com/KhronosGroup/ToneMapping/blob/main/PBR_Neutral/README.md
source_domain: github.com
fetched_at: '2026-12-29T01:08:54.994102Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: ground_truth
content_type: code
deprecated: false
summary: 'Khronos PBR Neutral spec: exact base colour reproduction guaranteed for
  0.08<=R,G,B<=0.8 (linear) for a shiny dielectric facing camera under unit white
  light; no hue shifts; analytically invertible; ships pbrNeutral.cube.'
---

[Skip to content](https://github.com/KhronosGroup/ToneMapping/blob/main/PBR_Neutral/README.md#start-of-content)
You signed in with another tab or window. [Reload](https://github.com/KhronosGroup/ToneMapping/blob/main/PBR_Neutral/README.md) to refresh your session. You signed out in another tab or window. [Reload](https://github.com/KhronosGroup/ToneMapping/blob/main/PBR_Neutral/README.md) to refresh your session. You switched accounts on another tab or window. [Reload](https://github.com/KhronosGroup/ToneMapping/blob/main/PBR_Neutral/README.md) to refresh your session. Dismiss alert
## Collapse file tree
## Files
Search this repository(forward slash)` forward slash/`
/
# README.md
Copy path
More file actions
More file actions
## Latest commit
Jun 17, 2024
[5c33594](https://github.com/KhronosGroup/ToneMapping/commit/5c335949ea04c97cd8ab97f54d0304caa8e9c292) · Jun 17, 2024
## History
[History](https://github.com/KhronosGroup/ToneMapping/commits/main/PBR_Neutral/README.md)
Open commit details
History
56 lines (41 loc) · 3.45 KB
/
# README.md
Copy path
## File metadata and controls
  * Preview
  * 

56 lines (41 loc) · 3.45 KB
Copy raw file
Download raw file
Outline
Edit and raw actions
# Khronos PBR Neutral Tone Mapper
For details on how this tone mapper was developed and what problems it solves, please see the [write-up](https://modelviewer.dev/examples/tone-mapping), complete with interactive graphics. You can also test it interactively against other tone mappers with your own GLBs and HDR lighting [here](https://tone-mapping.glitch.me/). Included files:
  * **pbrNeutral.glsl** a sample implementation of this tone mapping function.
  * **config.ocio** an OpenColorIO configuration defining an approximation of this tone mapper.
  * **pbrNeutral.cube** the LUT referenced by config.ocio.
  * **lut-writer.mjs** a script for generating the pbrNeutral.cube LUT and verifying the analytical inverse function.


Currently this tone mapper only supports output to sRGB (two flavors), but the goal is to expand that in the future. This tone mapper does not apply any gamut mapping, as it is assumed the PBR workflow uses Rec. 709 gamut for both input color textures and lighting (as in glTF), and thus the linear output is already contained within Rec. 709.
## OpenColorIO
The included OCIO configuration makes it easy to use PBR Neutral tone mapping in your existing workflows before they have adopted it natively. Most popular 3D artist tools have a way to supply a custom OpenColorIO config, where you can insert ours.
Example documentation:


## PBR Neutral Specification
= [ R , G , B ] , non-negative linear input color, in the Rec. 709 gamut.  = 0.04 , Fresnel reflection at normal incidence of common IoR = 1.5 materials.  = 0.8 − , parameter controlling when highlight compression starts.  = 0.15 , parameter controlling the speed of desaturation.
Note that all the following entities will be non-negative for all non-negative input.  x = min ( R , G , B )
f = { x − 4 x ≤ 2 x 2
p = max ( R − f , G − f , B − f ) = 1 − ( 1 − ) 2 p + 1 − 2 g = 1 ( p − ) + 1
= { − f p ≤ ( − f ) g + [ , , ] ( 1 − g ) p
is the linear output color, still in Rec. 709, but now in the [0, 1] range.
Notes regarding these equations:
  * = − for all input colors where  0.08 ≤ R ≤ 0.8 ,  0.08 ≤ G ≤ 0.8 , and  0.08 ≤ B ≤ 0.8 . This gives the range of base colors for which the guarantee holds that the base color will be exactly reproduced in the output render for a shiny dielectric material facing the camera under unitary-white lighting.
  * For all input colors, there are no hue shifts (angle around the white axis), as the only changes are within the plane defined by the input color and the white axis ( [ 1 , 1 , 1 ] ).
  * All partial derivatives of with respect to are continuous over the entire domain, vanishing at the boundaries, which is what reduces visual artifacts.
  * This mapping is 1:1 and analytically invertible.


You can’t perform that action at this time. 
