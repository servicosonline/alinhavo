---
title: three.js/src/materials/PointsMaterial.js at r187 · mrdoob/three.js · GitHub
id: threejssrcmaterialspointsmaterialjs-at-r187-mrdoobthreejs-github
tags:
- threejs-tecido-realismo-prova-8dc321
- three-js
created: '2026-12-29T01:17:57.981076Z'
updated: '2026-12-29T01:24:37.579676Z'
source: https://github.com/mrdoob/three.js/blob/r187/src/materials/PointsMaterial.js
source_domain: github.com
fetched_at: '2026-12-29T01:17:57.617874Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: ground_truth
content_type: code
deprecated: false
summary: 'PointsMaterial r187: pontos com size, map e sizeAttenuation'
---

[Skip to content](https://github.com/mrdoob/three.js/blob/r187/src/materials/PointsMaterial.js#start-of-content)
You signed in with another tab or window. [Reload](https://github.com/mrdoob/three.js/blob/r187/src/materials/PointsMaterial.js) to refresh your session. You signed out in another tab or window. [Reload](https://github.com/mrdoob/three.js/blob/r187/src/materials/PointsMaterial.js) to refresh your session. You switched accounts on another tab or window. [Reload](https://github.com/mrdoob/three.js/blob/r187/src/materials/PointsMaterial.js) to refresh your session. Dismiss alert
## Collapse file tree
## Files
View file on default branch
Search this repository(forward slash)` forward slash/`
/
# PointsMaterial.js
Copy path
More file actions
More file actions
## Latest commit
success
May 24, 2026
[fbb5e9e](https://github.com/mrdoob/three.js/commit/fbb5e9e41a58b9ca46441f9a5d5d8658345c37a3) · May 24, 2026
## History
[History](https://github.com/mrdoob/three.js/commits/r187/src/materials/PointsMaterial.js)
Open commit details
History
146 lines (122 loc) · 3.65 KB
/
# PointsMaterial.js
Copy path
## File metadata and controls
  * 

146 lines (122 loc) · 3.65 KB
Copy raw file
Download raw file
Open symbols panel
Edit and raw actions
import { Material } from './Material.js'; import { Color } from '../math/Color.js'; /** * A material for rendering point primitives. * * Materials define the appearance of renderable 3D objects. * * ```js * const vertices = []; * * for ( let i = 0; i < 10000; i ++ ) { * const x = THREE.MathUtils.randFloatSpread( 2000 ); * const y = THREE.MathUtils.randFloatSpread( 2000 ); * const z = THREE.MathUtils.randFloatSpread( 2000 ); * * vertices.push( x, y, z ); * } * * const geometry = new THREE.BufferGeometry(); * geometry.setAttribute( 'position', new THREE.Float32BufferAttribute( vertices, 3 ) ); * const material = new THREE.PointsMaterial( { color: 0x888888 } ); * const points = new THREE.Points( geometry, material ); * scene.add( points ); * ``` * * @augments Material */ class PointsMaterial extends Material { /** * Constructs a new points material. * * @param {Object} [parameters] - An object with one or more properties * defining the material's appearance. Any property of the material * (including any property from inherited materials) can be passed * in here. Color values can be passed any type of value accepted * by {@link Color#set}. */ constructor( parameters ) { super(); /** * This flag can be used for type testing. * * @type {boolean} * @readonly * @default true */ this.isPointsMaterial = true; this.type = 'PointsMaterial'; /** * Color of the material. * * @type {Color} * @default (1,1,1) */ this.color = new Color( 0xffffff ); /** * The color map. May optionally include an alpha channel, typically combined * with {@link Material#transparent} or {@link Material#alphaTest}. The texture map * color is modulated by the diffuse `color`. * * `map` represents color data, and the texture must be assigned a * {@link Texture#colorSpace}. Most `map` textures set * `texture.colorSpace = SRGBColorSpace`. * * @type {?Texture} * @default null */ this.map = null; /** * The alpha map is a grayscale texture that controls the opacity across the * surface (black: fully transparent; white: fully opaque). * * Only the color of the texture is used, ignoring the alpha channel if one * exists. For RGB and RGBA textures, the renderer will use the green channel * when sampling this texture due to the extra bit of precision provided for * green in DXT-compressed and uncompressed RGB 565 formats. Luminance-only and * luminance/alpha textures will also still work as expected. * * `alphaMap` represents non-color data. Any texture assigned must have * `texture.colorSpace = NoColorSpace` (default). * * @type {?Texture} * @default null */ this.alphaMap = null; /** * Defines the size of the points in pixels. * * Might be capped if the value exceeds hardware dependent parameters like [gl.ALIASED_POINT_SIZE_RANGE](https://developer.mozilla.org/en-US/docs/Web/API/WebGLRenderingContext/getParamete). * * @type {number} * @default 1 */ this.size = 1; /** * Specifies whether size of individual points is attenuated by the camera depth (perspective camera only). * * @type {boolean} * @default true */ this.sizeAttenuation = true; /** * Whether the material is affected by fog or not. * * @type {boolean} * @default true */ this.fog = true; this.setValues( parameters ); } copy( source ) { super.copy( source ); this.color.copy( source.color ); this.map = source.map; this.alphaMap = source.alphaMap; this.size = source.size; this.sizeAttenuation = source.sizeAttenuation; this.fog = source.fog; return this; } } export { PointsMaterial };
1
2
3
4
5
6
7
8
9
10
11
12
13
14
15
16
17
18
19
20
21
22
23
24
25
26
27
28
29
30
31
32
33
34
35
36
37
38
39
40
41
42
43
44
45
46
47
48
49
50
51
52
53
54
55
56
57
58
59
60
61
62
63
64
65
66
67
68
69
70
71
72
73
74
75
76
77
78
79
80
81
82
83
84
85
86
87
88
89
90
91
92
93
94
95
96
97
98
99
100
101
102
103
104
105
106
107
108
109
110
111
112
113
114
115
116
117
118
119
120
121
122
123
124
125
126
127
128
129
130
131
132
133
134
135
136
137
138
139
140
141
142
143
144
145
146
import { Material } from './Material.js';
import { Color } from '../math/Color.js';
/**
* A material for rendering point primitives.
* Materials define the appearance of renderable 3D objects.
* ```js
* const vertices = [];
* for ( let i = 0; i < 10000; i ++ ) {
* const x = THREE.MathUtils.randFloatSpread( 2000 );
* const y = THREE.MathUtils.randFloatSpread( 2000 );
* const z = THREE.MathUtils.randFloatSpread( 2000 );
* vertices.push( x, y, z );
* const geometry = new THREE.BufferGeometry();
* geometry.setAttribute( 'position', new THREE.Float32BufferAttribute( vertices, 3 ) );
* const material = new THREE.PointsMaterial( { color: 0x888888 } );
* const points = new THREE.Points( geometry, material );
* scene.add( points );
* ```
* @augments Material
class PointsMaterial extends Material {
* Constructs a new points material.
* @param {Object} [parameters] - An object with one or more properties
* defining the material's appearance. Any property of the material
* (including any property from inherited materials) can be passed
* in here. Color values can be passed any type of value accepted
* by {@link Color#set}.
constructor( parameters ) {
super();
* This flag can be used for type testing.
* @type {boolean}
* @readonly
* @default true
this.isPointsMaterial = true;
this.type = 'PointsMaterial';
* Color of the material.
* @type {Color}
* @default (1,1,1)
this.color = new Color( 0xffffff );
* The color map. May optionally include an alpha channel, typically combined
* with {@link Material#transparent} or {@link Material#alphaTest}. The texture map
* color is modulated by the diffuse `color`.
* `map` represents color data, and the texture must be assigned a
* {@link Texture#colorSpace}. Most `map` textures set
* `texture.colorSpace = SRGBColorSpace`.
* @type {?Texture}
* @default null
this.map = null;
* The alpha map is a grayscale texture that controls the opacity across the
* surface (black: fully transparent; white: fully opaque).
* Only the color of the texture is used, ignoring the alpha channel if one
* exists. For RGB and RGBA textures, the renderer will use the green channel
* when sampling this texture due to the extra bit of precision provided for
* green in DXT-compressed and uncompressed RGB 565 formats. Luminance-only and
* luminance/alpha textures will also still work as expected.
* `alphaMap` represents non-color data. Any texture assigned must have
* `texture.colorSpace = NoColorSpace` (default).
* @type {?Texture}
* @default null
this.alphaMap = null;
* Defines the size of the points in pixels.
* Might be capped if the value exceeds hardware dependent parameters like [gl.ALIASED_POINT_SIZE_RANGE](https://developer.mozilla.org/en-US/docs/Web/API/WebGLRenderingContext/getParamete).
* @type {number}
* @default 1
this.size = 1;
* Specifies whether size of individual points is attenuated by the camera depth (perspective camera only).
* @type {boolean}
* @default true
this.sizeAttenuation = true;
* Whether the material is affected by fog or not.
* @type {boolean}
* @default true
this.fog = true;
this.setValues( parameters );
copy( source ) {
super.copy( source );
this.color.copy( source.color );
this.map = source.map;
this.alphaMap = source.alphaMap;
this.size = source.size;
this.sizeAttenuation = source.sizeAttenuation;
this.fog = source.fog;
return this;
export { PointsMaterial };
You can’t perform that action at this time. 
While the code is focused, press Alt+F1 for a menu of operations.
