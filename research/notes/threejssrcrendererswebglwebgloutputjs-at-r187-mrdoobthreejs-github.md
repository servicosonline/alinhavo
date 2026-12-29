---
title: three.js/src/renderers/webgl/WebGLOutput.js at r187 · mrdoob/three.js · GitHub
id: threejssrcrendererswebglwebgloutputjs-at-r187-mrdoobthreejs-github
tags:
- threejs-tecido-realismo-prova-8dc321
- three-js
created: '2026-12-29T01:18:34.802939Z'
updated: '2026-12-29T01:24:39.269855Z'
source: https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLOutput.js
source_domain: github.com
fetched_at: '2026-12-29T01:18:33.426930Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: ground_truth
content_type: code
deprecated: false
summary: 'WebGLOutput r187: setEffects com alvo de 4 amostras e tone mapping na tela
  inteira, no fim'
---

[Skip to content](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLOutput.js#start-of-content)
You signed in with another tab or window. [Reload](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLOutput.js) to refresh your session. You signed out in another tab or window. [Reload](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLOutput.js) to refresh your session. You switched accounts on another tab or window. [Reload](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgl/WebGLOutput.js) to refresh your session. Dismiss alert
## Collapse file tree
## Files
View file on default branch
Search this repository(forward slash)` forward slash/`
/
# WebGLOutput.js
Copy path
More file actions
More file actions
## Latest commit
[WebGLRenderer: Support](https://github.com/mrdoob/three.js/commit/c684864b9a7f82db2daac6da6c853cb22f886ff2) [in](https://github.com/mrdoob/three.js/commit/c684864b9a7f82db2daac6da6c853cb22f886ff2) [. (](https://github.com/mrdoob/three.js/commit/c684864b9a7f82db2daac6da6c853cb22f886ff2)[#34858](https://github.com/mrdoob/three.js/pull/34858)[)](https://github.com/mrdoob/three.js/commit/c684864b9a7f82db2daac6da6c853cb22f886ff2)
success
Oct 7, 2026
[c684864](https://github.com/mrdoob/three.js/commit/c684864b9a7f82db2daac6da6c853cb22f886ff2) · Oct 7, 2026
## History
[History](https://github.com/mrdoob/three.js/commits/r187/src/renderers/webgl/WebGLOutput.js)
Open commit details
History
319 lines (219 loc) · 8.7 KB
/
# WebGLOutput.js
Copy path
## File metadata and controls
  * 

319 lines (219 loc) · 8.7 KB
Copy raw file
Download raw file
Open symbols panel
Edit and raw actions
import { NoToneMapping, LinearToneMapping, ReinhardToneMapping, CineonToneMapping, ACESFilmicToneMapping, AgXToneMapping, NeutralToneMapping, CustomToneMapping, SRGBTransfer, HalfFloatType, DepthStencilFormat, UnsignedInt248Type } from '../../constants.js'; import { BufferGeometry } from '../../core/BufferGeometry.js'; import { Float32BufferAttribute } from '../../core/BufferAttribute.js'; import { RawShaderMaterial } from '../../materials/RawShaderMaterial.js'; import { Mesh } from '../../objects/Mesh.js'; import { OrthographicCamera } from '../../cameras/OrthographicCamera.js'; import { DepthTexture } from '../../textures/DepthTexture.js'; import { WebGLRenderTarget } from '../WebGLRenderTarget.js'; import { ColorManagement } from '../../math/ColorManagement.js'; const toneMappingMap = { [ LinearToneMapping ]: 'LINEAR_TONE_MAPPING', [ ReinhardToneMapping ]: 'REINHARD_TONE_MAPPING', [ CineonToneMapping ]: 'CINEON_TONE_MAPPING', [ ACESFilmicToneMapping ]: 'ACES_FILMIC_TONE_MAPPING', [ AgXToneMapping ]: 'AGX_TONE_MAPPING', [ NeutralToneMapping ]: 'NEUTRAL_TONE_MAPPING', [ CustomToneMapping ]: 'CUSTOM_TONE_MAPPING' }; function WebGLOutput( type, width, height, antialias, depth, stencil ) { // render target for the scene pass (potentially multisampled) const targetScene = new WebGLRenderTarget( width, height, { type: type, depthBuffer: depth, stencilBuffer: stencil, samples: antialias ? 4 : 0, storeMultisampledDepthBuffer: false, storeMultisampledStencilBuffer: false, resolveDepthBuffer: false, resolveStencilBuffer: false } ); // single-sampled ping-pong buffers for post-processing effects, allocated on demand let targetA = null; let targetB = null; // scene depth for effects with needsDepthTexture set to true, allocated on demand let depthTexture = null; // create fullscreen triangle geometry const geometry = new BufferGeometry(); geometry.setAttribute( 'position', new Float32BufferAttribute( [ - 1, 3, 0, - 1, - 1, 0, 3, - 1, 0 ], 3 ) ); geometry.setAttribute( 'uv', new Float32BufferAttribute( [ 0, 2, 0, 0, 2, 0 ], 2 ) ); // create output material with tone mapping support const material = new RawShaderMaterial( { uniforms: { tDiffuse: { value: null } }, vertexShader: /* glsl */` precision highp float; uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix; attribute vec3 position; attribute vec2 uv; varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`, fragmentShader: /* glsl */` precision highp float; uniform sampler2D tDiffuse; varying vec2 vUv; #include <tonemapping_pars_fragment> #include <colorspace_pars_fragment> void main() { gl_FragColor = texture2D( tDiffuse, vUv ); #ifdef LINEAR_TONE_MAPPING gl_FragColor.rgb = LinearToneMapping( gl_FragColor.rgb ); #elif defined( REINHARD_TONE_MAPPING ) gl_FragColor.rgb = ReinhardToneMapping( gl_FragColor.rgb ); #elif defined( CINEON_TONE_MAPPING ) gl_FragColor.rgb = CineonToneMapping( gl_FragColor.rgb ); #elif defined( ACES_FILMIC_TONE_MAPPING ) gl_FragColor.rgb = ACESFilmicToneMapping( gl_FragColor.rgb ); #elif defined( AGX_TONE_MAPPING ) gl_FragColor.rgb = AgXToneMapping( gl_FragColor.rgb ); #elif defined( NEUTRAL_TONE_MAPPING ) gl_FragColor.rgb = NeutralToneMapping( gl_FragColor.rgb ); #elif defined( CUSTOM_TONE_MAPPING ) gl_FragColor.rgb = CustomToneMapping( gl_FragColor.rgb ); #endif #ifdef SRGB_TRANSFER gl_FragColor = sRGBTransferOETF( gl_FragColor ); #endif }`, depthTest: false, depthWrite: false } ); const mesh = new Mesh( geometry, material ); const camera = new OrthographicCamera( - 1, 1, 1, - 1, 0, 1 ); let _outputColorSpace = null; let _outputToneMapping = null; let _isCompositing = false; let _savedToneMapping; let _savedRenderTarget = null; let _effects = []; let _hasRenderPass = false; this.setSize = function ( width, height ) { targetScene.setSize( width, height ); if ( targetA !== null ) targetA.setSize( width, height ); if ( targetB !== null ) targetB.setSize( width, height ); for ( let i = 0; i < _effects.length; i ++ ) { const effect = _effects[ i ]; if ( effect.setSize ) effect.setSize( width, height ); } }; this.setEffects = function ( effects ) { _effects = effects; _hasRenderPass = _effects.length > 0 && _effects[ 0 ].isRenderPass === true; const width = targetScene.width; const height = targetScene.height; if ( _effects.length > 0 && targetA === null ) { targetA = new WebGLRenderTarget( width, height, { type: HalfFloatType, depthBuffer: false, stencilBuffer: false } ); targetB = new WebGLRenderTarget( width, height, { type: HalfFloatType, depthBuffer: false, stencilBuffer: false } ); } // only store and resolve the scene depth if an effect reads it const needsDepthTexture = depth === true && _effects.some( ( effect ) => effect.needsDepthTexture === true ); if ( needsDepthTexture !== ( targetScene.depthTexture !== null ) ) { if ( needsDepthTexture === true && depthTexture === null ) { depthTexture = new DepthTexture( width, height ); if ( stencil === true ) { depthTexture.format = DepthStencilFormat; depthTexture.type = UnsignedInt248Type; } } // release GPU resources so the scene target is rebuilt with the new depth setup targetScene.dispose(); targetScene.depthTexture = needsDepthTexture ? depthTexture : null; targetScene.resolveDepthBuffer = needsDepthTexture; targetScene.storeMultisampledDepthBuffer = needsDepthTexture; } for ( let i = 0; i < _effects.length; i ++ ) { const effect = _effects[ i ]; if ( effect.setSize ) effect.setSize( width, height ); if ( needsDepthTexture && effect.needsDepthTexture === true && effect.setDepthTexture ) effect.setDepthTexture( depthTexture ); } }; this.begin = function ( renderer, renderTarget ) { // Don't begin during compositing phase (post-processing effects call render()) if ( _isCompositing ) return false; if ( renderer.toneMapping === NoToneMapping && _effects.length === 0 ) return false; _savedRenderTarget = renderTarget; // resize internal buffers to match render target (e.g. XR resolution) if ( renderTarget !== null ) { const width = renderTarget.width; const height = renderTarget.height; if ( targetScene.width !== width || targetScene.height !== height ) { this.setSize( width, height ); } } // if the first effect is a RenderPass, it renders the scene itself (see end()) if ( _hasRenderPass === false ) { renderer.setRenderTarget( targetScene ); } // disable tone mapping during render - it will be applied in end() _savedToneMapping = renderer.toneMapping; renderer.toneMapping = NoToneMapping; return true; }; this.hasRenderPass = function () { return _hasRenderPass; }; this.end = function ( renderer, deltaTime ) { // restore tone mapping renderer.toneMapping = _savedToneMapping; _isCompositing = true; // run post-processing effects - the scene lives in the multisampled targetScene, // effects ping-pong between the single-sampled targetA and targetB let readBuffer = targetScene; let writeBuffer = targetA; for ( let i = 0; i < _effects.length; i ++ ) { const effect = _effects[ i ]; if ( effect.enabled === false ) continue; effect.render( renderer, writeBuffer, readBuffer, deltaTime ); if ( effect.needsSwap !== false ) { // keep targetScene out of the rotation so only the scene pass is multisampled readBuffer = writeBuffer; writeBuffer = ( writeBuffer === targetA ) ? targetB : targetA; } } // update output material defines if settings changed if ( _outputColorSpace !== renderer.outputColorSpace || _outputToneMapping !== renderer.toneMapping ) { _outputColorSpace = renderer.outputColorSpace; _outputToneMapping = renderer.toneMapping; material.defines = {}; if ( ColorManagement.getTransfer( _outputColorSpace ) === SRGBTransfer ) material.defines.SRGB_TRANSFER = ''; const toneMapping = toneMappingMap[ _outputToneMapping ]; if ( toneMapping ) material.defines[ toneMapping ] = ''; material.needsUpdate = true; } // final output to canvas (or XR render target) material.uniforms.tDiffuse.value = readBuffer.texture; renderer.setRenderTarget( _savedRenderTarget ); renderer.render( mesh, camera ); _savedRenderTarget = null; _isCompositing = false; }; this.isCompositing = function () { return _isCompositing; }; this.dispose = function () { targetScene.dispose(); if ( targetA !== null ) targetA.dispose(); if ( targetB !== null ) targetB.dispose(); geometry.dispose(); material.dispose(); }; } export { WebGLOutput };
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
147
148
149
150
151
152
153
154
155
156
157
158
159
160
161
162
163
164
165
166
167
168
169
170
171
172
173
174
175
176
177
178
179
180
181
182
183
184
185
186
187
188
189
190
191
192
193
194
195
196
197
198
199
200
201
202
203
204
205
206
207
208
209
210
211
212
213
214
215
216
217
218
219
220
221
222
223
224
225
226
227
228
229
230
231
232
233
234
235
236
237
238
239
240
241
242
243
244
245
246
247
248
249
250
251
252
253
254
255
256
257
258
259
260
261
262
263
264
265
266
267
268
269
270
271
272
273
274
275
276
277
278
279
280
281
282
283
284
285
286
287
288
289
290
291
292
293
294
295
296
297
298
299
300
301
302
303
304
305
306
307
308
309
310
311
312
313
314
315
316
317
318
319
import {
NoToneMapping,
LinearToneMapping,
ReinhardToneMapping,
CineonToneMapping,
ACESFilmicToneMapping,
AgXToneMapping,
NeutralToneMapping,
CustomToneMapping,
SRGBTransfer,
HalfFloatType,
DepthStencilFormat,
UnsignedInt248Type
} from '../../constants.js';
import { BufferGeometry } from '../../core/BufferGeometry.js';
import { Float32BufferAttribute } from '../../core/BufferAttribute.js';
import { RawShaderMaterial } from '../../materials/RawShaderMaterial.js';
import { Mesh } from '../../objects/Mesh.js';
import { OrthographicCamera } from '../../cameras/OrthographicCamera.js';
import { DepthTexture } from '../../textures/DepthTexture.js';
import { WebGLRenderTarget } from '../WebGLRenderTarget.js';
import { ColorManagement } from '../../math/ColorManagement.js';
const toneMappingMap = {
[ LinearToneMapping ]: 'LINEAR_TONE_MAPPING',
[ ReinhardToneMapping ]: 'REINHARD_TONE_MAPPING',
[ CineonToneMapping ]: 'CINEON_TONE_MAPPING',
[ ACESFilmicToneMapping ]: 'ACES_FILMIC_TONE_MAPPING',
[ AgXToneMapping ]: 'AGX_TONE_MAPPING',
[ NeutralToneMapping ]: 'NEUTRAL_TONE_MAPPING',
[ CustomToneMapping ]: 'CUSTOM_TONE_MAPPING'
function WebGLOutput( type, width, height, antialias, depth, stencil ) {
// render target for the scene pass (potentially multisampled)
const targetScene = new WebGLRenderTarget( width, height, {
type: type,
depthBuffer: depth,
stencilBuffer: stencil,
samples: antialias ? 4 : 0,
storeMultisampledDepthBuffer: false,
storeMultisampledStencilBuffer: false,
resolveDepthBuffer: false,
resolveStencilBuffer: false
// single-sampled ping-pong buffers for post-processing effects, allocated on demand
let targetA = null;
let targetB = null;
// scene depth for effects with needsDepthTexture set to true, allocated on demand
let depthTexture = null;
// create fullscreen triangle geometry
const geometry = new BufferGeometry();
geometry.setAttribute( 'position', new Float32BufferAttribute( [ - 1, 3, 0, - 1, - 1, 0, 3, - 1, 0 ], 3 ) );
geometry.setAttribute( 'uv', new Float32BufferAttribute( [ 0, 2, 0, 0, 2, 0 ], 2 ) );
// create output material with tone mapping support
const material = new RawShaderMaterial( {
uniforms: {
tDiffuse: { value: null }
vertexShader: /* glsl */`
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
attribute vec3 position;
attribute vec2 uv;
varying vec2 vUv;
void main() {
vUv = uv;
gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
fragmentShader: /* glsl */`
precision highp float;
uniform sampler2D tDiffuse;
varying vec2 vUv;
#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>
void main() {
gl_FragColor = texture2D( tDiffuse, vUv );
#ifdef LINEAR_TONE_MAPPING
gl_FragColor.rgb = LinearToneMapping( gl_FragColor.rgb );
#elif defined( REINHARD_TONE_MAPPING )
gl_FragColor.rgb = ReinhardToneMapping( gl_FragColor.rgb );
#elif defined( CINEON_TONE_MAPPING )
gl_FragColor.rgb = CineonToneMapping( gl_FragColor.rgb );
#elif defined( ACES_FILMIC_TONE_MAPPING )
gl_FragColor.rgb = ACESFilmicToneMapping( gl_FragColor.rgb );
#elif defined( AGX_TONE_MAPPING )
gl_FragColor.rgb = AgXToneMapping( gl_FragColor.rgb );
#elif defined( NEUTRAL_TONE_MAPPING )
gl_FragColor.rgb = NeutralToneMapping( gl_FragColor.rgb );
#elif defined( CUSTOM_TONE_MAPPING )
gl_FragColor.rgb = CustomToneMapping( gl_FragColor.rgb );
#endif
#ifdef SRGB_TRANSFER
gl_FragColor = sRGBTransferOETF( gl_FragColor );
#endif
depthTest: false,
depthWrite: false
const mesh = new Mesh( geometry, material );
const camera = new OrthographicCamera( - 1, 1, 1, - 1, 0, 1 );
let _outputColorSpace = null;
let _outputToneMapping = null;
let _isCompositing = false;
let _savedToneMapping;
let _savedRenderTarget = null;
let _effects = [];
let _hasRenderPass = false;
this.setSize = function ( width, height ) {
targetScene.setSize( width, height );
if ( targetA !== null ) targetA.setSize( width, height );
if ( targetB !== null ) targetB.setSize( width, height );
for ( let i = 0; i _effects.length; i ++ ) {
const effect = _effects[ i ];
if ( effect.setSize ) effect.setSize( width, height );
this.setEffects = function ( effects ) {
_effects = effects;
_hasRenderPass = _effects.length 0 _effects[ 0 ].isRenderPass === true;
const width = targetScene.width;
const height = targetScene.height;
if ( _effects.length 0 targetA === null ) {
targetA = new WebGLRenderTarget( width, height, { type: HalfFloatType, depthBuffer: false, stencilBuffer: false } );
targetB = new WebGLRenderTarget( width, height, { type: HalfFloatType, depthBuffer: false, stencilBuffer: false } );
// only store and resolve the scene depth if an effect reads it
const needsDepthTexture = depth === true _effects.some( ( effect ) => effect.needsDepthTexture === true );
if ( needsDepthTexture !== ( targetScene.depthTexture !== null ) ) {
if ( needsDepthTexture === true depthTexture === null ) {
depthTexture = new DepthTexture( width, height );
if ( stencil === true ) {
depthTexture.format = DepthStencilFormat;
depthTexture.type = UnsignedInt248Type;
// release GPU resources so the scene target is rebuilt with the new depth setup
targetScene.dispose();
targetScene.depthTexture = needsDepthTexture ? depthTexture : null;
targetScene.resolveDepthBuffer = needsDepthTexture;
targetScene.storeMultisampledDepthBuffer = needsDepthTexture;
for ( let i = 0; i _effects.length; i ++ ) {
const effect = _effects[ i ];
if ( effect.setSize ) effect.setSize( width, height );
if ( needsDepthTexture effect.needsDepthTexture === true effect.setDepthTexture ) effect.setDepthTexture( depthTexture );
this.begin = function ( renderer, renderTarget ) {
// Don't begin during compositing phase (post-processing effects call render())
if ( _isCompositing ) return false;
if ( renderer.toneMapping === NoToneMapping _effects.length === 0 ) return false;
_savedRenderTarget = renderTarget;
// resize internal buffers to match render target (e.g. XR resolution)
if ( renderTarget !== null ) {
const width = renderTarget.width;
const height = renderTarget.height;
if ( targetScene.width !== width || targetScene.height !== height ) {
this.setSize( width, height );
// if the first effect is a RenderPass, it renders the scene itself (see end())
if ( _hasRenderPass === false ) {
renderer.setRenderTarget( targetScene );
// disable tone mapping during render - it will be applied in end()
_savedToneMapping = renderer.toneMapping;
renderer.toneMapping = NoToneMapping;
return true;
this.hasRenderPass = function () {
return _hasRenderPass;
this.end = function ( renderer, deltaTime ) {
// restore tone mapping
renderer.toneMapping = _savedToneMapping;
_isCompositing = true;
// run post-processing effects - the scene lives in the multisampled targetScene,
// effects ping-pong between the single-sampled targetA and targetB
let readBuffer = targetScene;
let writeBuffer = targetA;
for ( let i = 0; i _effects.length; i ++ ) {
const effect = _effects[ i ];
if ( effect.enabled === false ) continue;
effect.render( renderer, writeBuffer, readBuffer, deltaTime );
if ( effect.needsSwap !== false ) {
// keep targetScene out of the rotation so only the scene pass is multisampled
readBuffer = writeBuffer;
writeBuffer = ( writeBuffer === targetA ) ? targetB : targetA;
// update output material defines if settings changed
if ( _outputColorSpace !== renderer.outputColorSpace || _outputToneMapping !== renderer.toneMapping ) {
_outputColorSpace = renderer.outputColorSpace;
_outputToneMapping = renderer.toneMapping;
material.defines = {};
if ( ColorManagement.getTransfer( _outputColorSpace ) === SRGBTransfer ) material.defines.SRGB_TRANSFER = '';
const toneMapping = toneMappingMap[ _outputToneMapping ];
if ( toneMapping ) material.defines[ toneMapping ] = '';
material.needsUpdate = true;
// final output to canvas (or XR render target)
material.uniforms.tDiffuse.value = readBuffer.texture;
renderer.setRenderTarget( _savedRenderTarget );
renderer.render( mesh, camera );
_savedRenderTarget = null;
_isCompositing = false;
this.isCompositing = function () {
return _isCompositing;
this.dispose = function () {
targetScene.dispose();
if ( targetA !== null ) targetA.dispose();
if ( targetB !== null ) targetB.dispose();
geometry.dispose();
material.dispose();
export { WebGLOutput };
You can’t perform that action at this time. 
While the code is focused, press Alt+F1 for a menu of operations.
