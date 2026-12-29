---
title: three.js/examples/webgl_shadow_contact.html at r187 · mrdoob/three.js · GitHub
id: threejsexampleswebgl_shadow_contacthtml-at-r187-mrdoobthreejs-github
tags:
- threejs-tecido-realismo-prova-8dc321
- three-js
created: '2026-12-29T01:18:14.383615Z'
updated: '2026-12-29T01:24:36.642830Z'
source: https://github.com/mrdoob/three.js/blob/r187/examples/webgl_shadow_contact.html
source_domain: github.com
fetched_at: '2026-12-29T01:18:14.024928Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: ground_truth
content_type: code
deprecated: false
summary: 'Exemplo r187 de sombra de contato: profundidade vista de baixo, dois desfoques
  e plano no chão'
---

[Skip to content](https://github.com/mrdoob/three.js/blob/r187/examples/webgl_shadow_contact.html#start-of-content)
You signed in with another tab or window. [Reload](https://github.com/mrdoob/three.js/blob/r187/examples/webgl_shadow_contact.html) to refresh your session. You signed out in another tab or window. [Reload](https://github.com/mrdoob/three.js/blob/r187/examples/webgl_shadow_contact.html) to refresh your session. You switched accounts on another tab or window. [Reload](https://github.com/mrdoob/three.js/blob/r187/examples/webgl_shadow_contact.html) to refresh your session. Dismiss alert
## Collapse file tree
## Files
View file on default branch
Search this repository(forward slash)` forward slash/`
/
# webgl_shadow_contact.html
Copy path
More file actions
More file actions
## Latest commit
[Examples: Add Open Graph Protocol fields. (](https://github.com/mrdoob/three.js/commit/bae834d3558321fd3b38200735eebfb6acb5e149)[#33543](https://github.com/mrdoob/three.js/pull/33543)[)](https://github.com/mrdoob/three.js/commit/bae834d3558321fd3b38200735eebfb6acb5e149)
success
May 9, 2026
[bae834d](https://github.com/mrdoob/three.js/commit/bae834d3558321fd3b38200735eebfb6acb5e149) · May 9, 2026
## History
[History](https://github.com/mrdoob/three.js/commits/r187/examples/webgl_shadow_contact.html)
Open commit details
History
331 lines (239 loc) · 9.38 KB
/
# webgl_shadow_contact.html
Copy path
## File metadata and controls
  * 

331 lines (239 loc) · 9.38 KB
Copy raw file
Download raw file
Open symbols panel
Edit and raw actions
<!DOCTYPE html> <html lang="en"> <head> <title>three.js webgl - contact shadows</title> <meta charset="utf-8"> <meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no"> <meta property="og:title" content="three.js webgl - contact shadows"> <meta property="og:type" content="website"> <meta property="og:url" content="https://threejs.org/examples/webgl_shadow_contact.html"> <meta property="og:image" content="https://threejs.org/examples/screenshots/webgl_shadow_contact.jpg"> <link type="text/css" rel="stylesheet" href="main.css"> <style> body { background-color: #fff; color: #000; } a { color: #08f; } </style> </head> <body> <div id="info"> <a href="https://threejs.org" target="_blank" rel="noopener">three.js</a> webgl - contact shadows </div> <script type="importmap"> { "imports": { "three": "../build/three.module.js", "three/addons/": "./jsm/" } } </script> <script type="module"> import * as THREE from 'three'; import { OrbitControls } from 'three/addons/controls/OrbitControls.js'; import Stats from 'three/addons/libs/stats.module.js'; import { GUI } from 'three/addons/libs/lil-gui.module.min.js'; import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js'; import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js'; let camera, scene, renderer, stats, gui; const meshes = []; const PLANE_WIDTH = 2.5; const PLANE_HEIGHT = 2.5; const CAMERA_HEIGHT = 0.3; const state = { shadow: { blur: 3.5, darkness: 1, opacity: 1, }, plane: { color: '#ffffff', opacity: 1, }, showWireframe: false, }; let shadowGroup, renderTarget, renderTargetBlur, shadowCamera, cameraHelper, depthMaterial, horizontalBlurMaterial, verticalBlurMaterial; let plane, blurPlane, fillPlane; init(); function init() { camera = new THREE.PerspectiveCamera( 50, window.innerWidth / window.innerHeight, 0.1, 100 ); camera.position.set( 0.5, 1, 2 ); scene = new THREE.Scene(); scene.background = new THREE.Color( 0xffffff ); stats = new Stats(); document.body.appendChild( stats.dom ); window.addEventListener( 'resize', onWindowResize ); // add the example meshes const geometries = [ new THREE.BoxGeometry( 0.4, 0.4, 0.4 ), new THREE.IcosahedronGeometry( 0.3 ), new THREE.TorusKnotGeometry( 0.4, 0.05, 256, 24, 1, 3 ) ]; const material = new THREE.MeshNormalMaterial(); for ( let i = 0, l = geometries.length; i < l; i ++ ) { const angle = ( i / l ) * Math.PI * 2; const geometry = geometries[ i ]; const mesh = new THREE.Mesh( geometry, material ); mesh.position.y = 0.1; mesh.position.x = Math.cos( angle ) / 2.0; mesh.position.z = Math.sin( angle ) / 2.0; scene.add( mesh ); meshes.push( mesh ); } // the container, if you need to move the plane just move this shadowGroup = new THREE.Group(); shadowGroup.position.y = - 0.3; scene.add( shadowGroup ); // the render target that will show the shadows in the plane texture renderTarget = new THREE.WebGLRenderTarget( 512, 512 ); renderTarget.texture.generateMipmaps = false; // the render target that we will use to blur the first render target renderTargetBlur = new THREE.WebGLRenderTarget( 512, 512 ); renderTargetBlur.texture.generateMipmaps = false; // make a plane and make it face up const planeGeometry = new THREE.PlaneGeometry( PLANE_WIDTH, PLANE_HEIGHT ).rotateX( Math.PI / 2 ); const planeMaterial = new THREE.MeshBasicMaterial( { map: renderTarget.texture, opacity: state.shadow.opacity, transparent: true, depthWrite: false, } ); plane = new THREE.Mesh( planeGeometry, planeMaterial ); // make sure it's rendered after the fillPlane plane.renderOrder = 1; shadowGroup.add( plane ); // the y from the texture is flipped! plane.scale.y = - 1; // the plane onto which to blur the texture blurPlane = new THREE.Mesh( planeGeometry ); blurPlane.visible = false; shadowGroup.add( blurPlane ); // the plane with the color of the ground const fillPlaneMaterial = new THREE.MeshBasicMaterial( { color: state.plane.color, opacity: state.plane.opacity, transparent: true, depthWrite: false, } ); fillPlane = new THREE.Mesh( planeGeometry, fillPlaneMaterial ); fillPlane.rotateX( Math.PI ); shadowGroup.add( fillPlane ); // the camera to render the depth material from shadowCamera = new THREE.OrthographicCamera( - PLANE_WIDTH / 2, PLANE_WIDTH / 2, PLANE_HEIGHT / 2, - PLANE_HEIGHT / 2, 0, CAMERA_HEIGHT ); shadowCamera.rotation.x = Math.PI / 2; // get the camera to look up shadowGroup.add( shadowCamera ); cameraHelper = new THREE.CameraHelper( shadowCamera ); // like MeshDepthMaterial, but goes from black to transparent depthMaterial = new THREE.MeshDepthMaterial(); depthMaterial.userData.darkness = { value: state.shadow.darkness }; depthMaterial.onBeforeCompile = function ( shader ) { shader.uniforms.darkness = depthMaterial.userData.darkness; shader.fragmentShader = /* glsl */` uniform float darkness; ${shader.fragmentShader.replace( 'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );', 'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * darkness );' )} `; }; depthMaterial.depthTest = false; depthMaterial.depthWrite = false; horizontalBlurMaterial = new THREE.ShaderMaterial( HorizontalBlurShader ); horizontalBlurMaterial.depthTest = false; verticalBlurMaterial = new THREE.ShaderMaterial( VerticalBlurShader ); verticalBlurMaterial.depthTest = false; // gui = new GUI(); const shadowFolder = gui.addFolder( 'shadow' ); shadowFolder.open(); const planeFolder = gui.addFolder( 'plane' ); planeFolder.open(); shadowFolder.add( state.shadow, 'blur', 0, 15, 0.1 ); shadowFolder.add( state.shadow, 'darkness', 1, 5, 0.1 ).onChange( function () { depthMaterial.userData.darkness.value = state.shadow.darkness; } ); shadowFolder.add( state.shadow, 'opacity', 0, 1, 0.01 ).onChange( function () { plane.material.opacity = state.shadow.opacity; } ); planeFolder.addColor( state.plane, 'color' ).onChange( function () { fillPlane.material.color = new THREE.Color( state.plane.color ); } ); planeFolder.add( state.plane, 'opacity', 0, 1, 0.01 ).onChange( function () { fillPlane.material.opacity = state.plane.opacity; } ); gui.add( state, 'showWireframe' ).onChange( function () { if ( state.showWireframe ) { scene.add( cameraHelper ); } else { scene.remove( cameraHelper ); } } ); // renderer = new THREE.WebGLRenderer( { antialias: true } ); renderer.setPixelRatio( window.devicePixelRatio ); renderer.setSize( window.innerWidth, window.innerHeight ); renderer.setAnimationLoop( animate ); document.body.appendChild( renderer.domElement ); // new OrbitControls( camera, renderer.domElement ); } function onWindowResize() { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize( window.innerWidth, window.innerHeight ); } // renderTarget --> blurPlane (horizontalBlur) --> renderTargetBlur --> blurPlane (verticalBlur) --> renderTarget function blurShadow( amount ) { blurPlane.visible = true; // blur horizontally and draw in the renderTargetBlur blurPlane.material = horizontalBlurMaterial; blurPlane.material.uniforms.tDiffuse.value = renderTarget.texture; horizontalBlurMaterial.uniforms.h.value = amount * 1 / 256; renderer.setRenderTarget( renderTargetBlur ); renderer.render( blurPlane, shadowCamera ); // blur vertically and draw in the main renderTarget blurPlane.material = verticalBlurMaterial; blurPlane.material.uniforms.tDiffuse.value = renderTargetBlur.texture; verticalBlurMaterial.uniforms.v.value = amount * 1 / 256; renderer.setRenderTarget( renderTarget ); renderer.render( blurPlane, shadowCamera ); blurPlane.visible = false; } function animate( ) { meshes.forEach( mesh => { mesh.rotation.x += 0.01; mesh.rotation.y += 0.02; } ); // // remove the background const initialBackground = scene.background; scene.background = null; // force the depthMaterial to everything cameraHelper.visible = false; scene.overrideMaterial = depthMaterial; // set renderer clear alpha const initialClearAlpha = renderer.getClearAlpha(); renderer.setClearAlpha( 0 ); // render to the render target to get the depths renderer.setRenderTarget( renderTarget ); renderer.render( scene, shadowCamera ); // and reset the override material scene.overrideMaterial = null; cameraHelper.visible = true; blurShadow( state.shadow.blur ); // a second pass to reduce the artifacts // (0.4 is the minimum blur amount so that the artifacts are gone) blurShadow( state.shadow.blur * 0.4 ); // reset and render the normal scene renderer.setRenderTarget( null ); renderer.setClearAlpha( initialClearAlpha ); scene.background = initialBackground; renderer.render( scene, camera ); stats.update(); } </script> </body> </html>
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
320
321
322
323
324
325
326
327
328
329
330
331
<!DOCTYPE html>
<html lang="en">
head
<title>three.js webgl - contact shadows</title>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no">
<meta property="og:title" content="three.js webgl - contact shadows">
<meta property="og:type" content="website">
<meta property="og:url" content="https://threejs.org/examples/webgl_shadow_contact.html">
<meta property="og:image" content="https://threejs.org/examples/screenshots/webgl_shadow_contact.jpg">
<link type="text/css" rel="stylesheet" href="main.css">
style
body {
background-color: ;
color: ;
color: ;
</style
</head
body
<div id="info">
<a href="https://threejs.org" target="_blank" rel="noopener">three.js</a> webgl - contact shadows
</div
<script type="importmap">
"imports": {
"three": "../build/three.module.js",
"three/addons/": "./jsm/"
</script
<script type="module">
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import Stats from 'three/addons/libs/stats.module.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';
let camera, scene, renderer, stats, gui;
const meshes = [];
const PLANE_WIDTH = 2.5;
const PLANE_HEIGHT = 2.5;
const CAMERA_HEIGHT = 0.3;
const state = {
shadow: {
blur: 3.5,
darkness: 1,
opacity: 1,
plane: {
color: '#ffffff',
opacity: 1,
showWireframe: false,
let shadowGroup, renderTarget, renderTargetBlur, shadowCamera, cameraHelper, depthMaterial, horizontalBlurMaterial, verticalBlurMaterial;
let plane, blurPlane, fillPlane;
init();
function init() {
camera = new THREE.PerspectiveCamera( 50, window.innerWidth / window.innerHeight, 0.1, 100 );
camera.position.set( 0.5, 1, 2 );
scene = new THREE.Scene();
scene.background = new THREE.Color( 0xffffff );
stats = new Stats();
document.body.appendChild( stats.dom );
window.addEventListener( 'resize', onWindowResize );
// add the example meshes
const geometries = [
new THREE.BoxGeometry( 0.4, 0.4, 0.4 ),
new THREE.IcosahedronGeometry( 0.3 ),
new THREE.TorusKnotGeometry( 0.4, 0.05, 256, 24, 1, 3 )
const material = new THREE.MeshNormalMaterial();
for ( let i = 0, l = geometries.length; i l; i ++ ) {
const angle = ( i / l ) * Math.PI * 2;
const geometry = geometries[ i ];
const mesh = new THREE.Mesh( geometry, material );
mesh.position.y = 0.1;
mesh.position.x = Math.cos( angle ) / 2.0;
mesh.position.z = Math.sin( angle ) / 2.0;
scene.add( mesh );
meshes.push( mesh );
// the container, if you need to move the plane just move this
shadowGroup = new THREE.Group();
shadowGroup.position.y = - 0.3;
scene.add( shadowGroup );
// the render target that will show the shadows in the plane texture
renderTarget = new THREE.WebGLRenderTarget( 512, 512 );
renderTarget.texture.generateMipmaps = false;
// the render target that we will use to blur the first render target
renderTargetBlur = new THREE.WebGLRenderTarget( 512, 512 );
renderTargetBlur.texture.generateMipmaps = false;
// make a plane and make it face up
const planeGeometry = new THREE.PlaneGeometry( PLANE_WIDTH, PLANE_HEIGHT ).rotateX( Math.PI / 2 );
const planeMaterial = new THREE.MeshBasicMaterial( {
map: renderTarget.texture,
opacity: state.shadow.opacity,
transparent: true,
depthWrite: false,
plane = new THREE.Mesh( planeGeometry, planeMaterial );
// make sure it's rendered after the fillPlane
plane.renderOrder = 1;
shadowGroup.add( plane );
// the y from the texture is flipped!
plane.scale.y = - 1;
// the plane onto which to blur the texture
blurPlane = new THREE.Mesh( planeGeometry );
blurPlane.visible = false;
shadowGroup.add( blurPlane );
// the plane with the color of the ground
const fillPlaneMaterial = new THREE.MeshBasicMaterial( {
color: state.plane.color,
opacity: state.plane.opacity,
transparent: true,
depthWrite: false,
fillPlane = new THREE.Mesh( planeGeometry, fillPlaneMaterial );
fillPlane.rotateX( Math.PI );
shadowGroup.add( fillPlane );
// the camera to render the depth material from
shadowCamera = new THREE.OrthographicCamera( - PLANE_WIDTH / 2, PLANE_WIDTH / 2, PLANE_HEIGHT / 2, - PLANE_HEIGHT / 2, 0, CAMERA_HEIGHT );
shadowCamera.rotation.x = Math.PI / 2; // get the camera to look up
shadowGroup.add( shadowCamera );
cameraHelper = new THREE.CameraHelper( shadowCamera );
// like MeshDepthMaterial, but goes from black to transparent
depthMaterial = new THREE.MeshDepthMaterial();
depthMaterial.userData.darkness = { value: state.shadow.darkness };
depthMaterial.onBeforeCompile = function ( shader ) {
shader.uniforms.darkness = depthMaterial.userData.darkness;
shader.fragmentShader = /* glsl */`
uniform float darkness;
${shader.fragmentShader.replace(
'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * darkness );'
depthMaterial.depthTest = false;
depthMaterial.depthWrite = false;
horizontalBlurMaterial = new THREE.ShaderMaterial( HorizontalBlurShader );
horizontalBlurMaterial.depthTest = false;
verticalBlurMaterial = new THREE.ShaderMaterial( VerticalBlurShader );
verticalBlurMaterial.depthTest = false;
gui = new GUI();
const shadowFolder = gui.addFolder( 'shadow' );
shadowFolder.open();
const planeFolder = gui.addFolder( 'plane' );
planeFolder.open();
shadowFolder.add( state.shadow, 'blur', 0, 15, 0.1 );
shadowFolder.add( state.shadow, 'darkness', 1, 5, 0.1 ).onChange( function () {
depthMaterial.userData.darkness.value = state.shadow.darkness;
shadowFolder.add( state.shadow, 'opacity', 0, 1, 0.01 ).onChange( function () {
plane.material.opacity = state.shadow.opacity;
planeFolder.addColor( state.plane, 'color' ).onChange( function () {
fillPlane.material.color = new THREE.Color( state.plane.color );
planeFolder.add( state.plane, 'opacity', 0, 1, 0.01 ).onChange( function () {
fillPlane.material.opacity = state.plane.opacity;
gui.add( state, 'showWireframe' ).onChange( function () {
if ( state.showWireframe ) {
scene.add( cameraHelper );
} else {
scene.remove( cameraHelper );
renderer = new THREE.WebGLRenderer( { antialias: true } );
renderer.setPixelRatio( window.devicePixelRatio );
renderer.setSize( window.innerWidth, window.innerHeight );
renderer.setAnimationLoop( animate );
document.body.appendChild( renderer.domElement );
new OrbitControls( camera, renderer.domElement );
function onWindowResize() {
camera.aspect = window.innerWidth / window.innerHeight;
camera.updateProjectionMatrix();
renderer.setSize( window.innerWidth, window.innerHeight );
// renderTarget --> blurPlane (horizontalBlur) --> renderTargetBlur --> blurPlane (verticalBlur) --> renderTarget
function blurShadow( amount ) {
blurPlane.visible = true;
// blur horizontally and draw in the renderTargetBlur
blurPlane.material = horizontalBlurMaterial;
blurPlane.material.uniforms.tDiffuse.value = renderTarget.texture;
horizontalBlurMaterial.uniforms.h.value = amount * 1 / 256;
renderer.setRenderTarget( renderTargetBlur );
renderer.render( blurPlane, shadowCamera );
// blur vertically and draw in the main renderTarget
blurPlane.material = verticalBlurMaterial;
blurPlane.material.uniforms.tDiffuse.value = renderTargetBlur.texture;
verticalBlurMaterial.uniforms.v.value = amount * 1 / 256;
renderer.setRenderTarget( renderTarget );
renderer.render( blurPlane, shadowCamera );
blurPlane.visible = false;
function animate( ) {
meshes.forEach( mesh => {
mesh.rotation.x += 0.01;
mesh.rotation.y += 0.02;
// remove the background
const initialBackground = scene.background;
scene.background = null;
// force the depthMaterial to everything
cameraHelper.visible = false;
scene.overrideMaterial = depthMaterial;
// set renderer clear alpha
const initialClearAlpha = renderer.getClearAlpha();
renderer.setClearAlpha( 0 );
// render to the render target to get the depths
renderer.setRenderTarget( renderTarget );
renderer.render( scene, shadowCamera );
// and reset the override material
scene.overrideMaterial = null;
cameraHelper.visible = true;
blurShadow( state.shadow.blur );
// a second pass to reduce the artifacts
// (0.4 is the minimum blur amount so that the artifacts are gone)
blurShadow( state.shadow.blur * 0.4 );
// reset and render the normal scene
renderer.setRenderTarget( null );
renderer.setClearAlpha( initialClearAlpha );
scene.background = initialBackground;
renderer.render( scene, camera );
stats.update();
</script
</body
</html
You can’t perform that action at this time. 
While the code is focused, press Alt+F1 for a menu of operations.
