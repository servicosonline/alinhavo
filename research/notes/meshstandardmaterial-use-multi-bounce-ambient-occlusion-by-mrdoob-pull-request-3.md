---
title: 'MeshStandardMaterial: Use multi-bounce ambient occlusion. by mrdoob · Pull
  Request #35586 · mrdoob/three.js'
id: meshstandardmaterial-use-multi-bounce-ambient-occlusion-by-mrdoob-pull-request-3
tags:
- threejs-tecido-realismo-prova-8dc321
- ambient-occlusion
created: '2026-12-29T01:11:55.062369Z'
updated: '2026-12-29T01:13:36.031583Z'
source: https://github.com/mrdoob/three.js/pull/35586
source_domain: github.com
fetched_at: '2026-12-29T01:11:54.721618Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: ground_truth
content_type: code
deprecated: false
summary: 'PR #35586 (r188): aplica o cubico de Jimenez 2016 por canal ao AO; com AO
  0,5 o branco escurece para 0,9 em vez de 0,5 e cores saturadas nao ficam cinza;
  so Standard/Physical, sheen e clearcoat mantem o AO puro.'
---

*Suggested by [[migration-guide-mrdoobthreejs-wiki-github]] — multi-bounce AO PR cited in r188 migration*

[Skip to content](https://github.com/mrdoob/three.js/pull/35586#start-of-content)
You signed in with another tab or window. [Reload](https://github.com/mrdoob/three.js/pull/35586) to refresh your session. You signed out in another tab or window. [Reload](https://github.com/mrdoob/three.js/pull/35586) to refresh your session. You switched accounts on another tab or window. [Reload](https://github.com/mrdoob/three.js/pull/35586) to refresh your session. Dismiss alert
## Conversation
### 
![@mrdoob](https://avatars.githubusercontent.com/u/97088?s=48&v=4) **[mrdoob](https://github.com/mrdoob) ** commented [Nov 18, 2026](https://github.com/mrdoob/three.js/pull/35586#issue-6459003832) •
edited 
Loading
###  Uh oh! 
There was an error while loading. [Please reload this page](https://github.com/mrdoob/three.js/pull/35586).
Copy link  Copy Markdown 
Owner
Related PRs: [#32067](https://github.com/mrdoob/three.js/pull/32067), [#32073](https://github.com/mrdoob/three.js/pull/32073), [#32097](https://github.com/mrdoob/three.js/pull/32097), [#32107](https://github.com/mrdoob/three.js/pull/32107)
**Previous attempts**
  * [WebGLRenderer: Improve ambient occlusion handling in PBR materials. #32067](https://github.com/mrdoob/three.js/pull/32067): the cubic blended 50/50 with plain AO, plus a horizon fade on specular occlusion. On a scene with baked AO, panel gaps and walls glowed at grazing angles.
  * [WebGLRenderer: Improve ambient occlusion with multi-bounce and better specular occlusion #32073](https://github.com/mrdoob/three.js/pull/32073): the full cubic, plus a roughness² remap of `computeSpecularOcclusion()`. The same scene read as a contrast boost at grazing angles.
  * [WebGLRenderer: Add multi-bounce ambient occlusion #32097](https://github.com/mrdoob/three.js/pull/32097): the full cubic on indirect diffuse only, `WebGLRenderer` only. Closed without review comments.
  * [WebGLRenderer: Fix specular occlusion for smooth metals #32107](https://github.com/mrdoob/three.js/pull/32107): [WebGLRenderer: Add multi-bounce ambient occlusion #32097](https://github.com/mrdoob/three.js/pull/32097) plus turning specular occlusion off below roughness 0.1.


**How this one differs**
  * `computeSpecularOcclusion()` is untouched. The artifacts reported on [WebGLRenderer: Improve ambient occlusion handling in PBR materials. #32067](https://github.com/mrdoob/three.js/pull/32067) and [WebGLRenderer: Improve ambient occlusion with multi-bounce and better specular occlusion #32073](https://github.com/mrdoob/three.js/pull/32073) changed with the view angle, so they came from their specular occlusion changes. The cubic does not depend on the view.
  * The full cubic, no blend.
  * Both renderers. On `WebGPURenderer` it also covers GTAO and SSAO through `builtinAOContext`, not only `aoMap`.
  * Indirect specular also goes through the cubic, with the specular color as albedo, as in Filament. Dielectrics (F0 0.04) are unchanged, and bright metals darken less in crevices. On `WebGLRenderer` this is the only difference from [WebGLRenderer: Add multi-bounce ambient occlusion #32097](https://github.com/mrdoob/three.js/pull/32097).


**Description**
`aoMap` and the AO nodes darkened white and black materials by the same amount. In real crevices light bounces off light surfaces, so they darken less. This applies the cubic fit from Jimenez et al. 2016, "Practical Realtime Strategies for Accurate Indirect Occlusion", per color channel:

```
vec3 a = 2.0404 * albedo - 0.3324;
vec3 b = - 4.7951 * albedo + 0.6417;
vec3 c = 2.7552 * albedo + 0.6903;

return max( vec3( visibility ), ( ( visibility * a + b ) * visibility + c ) * visibility );
```

  * Indirect diffuse uses the diffuse albedo. At AO 0.5, white now darkens to 0.9 instead of 0.5, black still darkens to 0.5. Saturated colors stay saturated in crevices instead of turning grey.
  * `WebGLRenderer`: `computeMultiBounceOcclusion()` in `lights_physical_pars_fragment`, used by `aomap_fragment`.
  * `WebGPURenderer`: `PhysicalLightingModel.ambientOcclusion()`.
  * Only `MeshStandardMaterial` and `MeshPhysicalMaterial`. Clearcoat and sheen keep the plain AO value.

  
| Before  | After  |  
| --- | --- |  
|  `aoMap`, WebGPU  |  
|  `aoMap`, WebGL  |  
| GTAO, WebGPU  |  
|  `aoMap` furnace chart, WebGPU  |  
|  `aoMap` furnace chart, WebGL  |  
Furnace chart, linear output at AO 0.5, after divided by before. Both renderers give identical pixels:  
| Albedo  | 0  | 0.2  | 0.4  | 0.6  | 0.8  | 1  |  
| --- | --- | --- | --- | --- | --- | --- |  
| Expected  | 1.00  | 1.10  | 1.28  | 1.45  | 1.62  | 1.80  |  
| Dielectric  | 1.00  | 1.09  | 1.26  | 1.42  | 1.58  | 1.77  |  
| Metal  | 1.10  | 1.29  | 1.45  | 1.63  | 1.80  |  
The dielectric row is slightly lower because its diffuse loses about 4% to the specular lobe.
/cc [@bhouston](https://github.com/bhouston)
### 
**[github-actions](https://github.com/apps/github-actions) Bot ** commented [Nov 18, 2026](https://github.com/mrdoob/three.js/pull/35586#issuecomment-6967769997) •
edited 
Loading
###  Uh oh! 
There was an error while loading. [Please reload this page](https://github.com/mrdoob/three.js/pull/35586).
Copy link  Copy Markdown   
| 
### 📦 Bundle size
_Full ESM build including core, minified and gzipped._  
 | Before  | After  | Diff  |  
| --- | --- | --- |  
| Core  | 395.31 **103.61**  | 395.31 **103.61**  | +0 B **+0 B**  |  
| WebGL  | 782.68 **195.69**  | 783.44 **195.93**  | +756 B **+242 B**  |  
| WebGPU  | 1119.92 **301.91**  | 1120.09 **301.99**  | +171 B **+73 B**  |  
| WebGPU Nodes  | 1117.87 **301.56**  | 1118.04 **301.63**  | +171 B **+72 B**  |  
### 🌳 Bundle size after tree-shaking
_Minimal build including a renderer, camera, empty scene, and dependencies._  
| Before  | After  | Diff  |  
| --- | --- | --- |  
| WebGL  | 519.54 **125.06**  | 520.12 **125.20**  | +579 B **+143 B**  |  
| WebGPU  | 793.58 **212.91**  | 793.75 **213.03**  | +171 B **+124 B**  |  
| WebGPU Nodes  | 739.83 **199.40**  | 739.83 **199.40**  | +0 B **+0 B**  |  
 |  
### 
**[github-actions](https://github.com/apps/github-actions) Bot ** commented [Nov 18, 2026](https://github.com/mrdoob/three.js/pull/35586#issuecomment-6967907714) •
edited 
Loading
###  Uh oh! 
There was an error while loading. [Please reload this page](https://github.com/mrdoob/three.js/pull/35586).
Copy link  Copy Markdown   
| 
### 🖼️ E2E screenshot tests
✅ All examples render correctly again ([run](https://github.com/mrdoob/three.js/actions/runs/44279461949)).  |  
| --- |  
### 
**[mrdoob](https://github.com/mrdoob) ** commented [Nov 18, 2026](https://github.com/mrdoob/three.js/pull/35586#issuecomment-6968150631)
Copy link  Copy Markdown 
Owner Author  
|  /ping [@FrostKiwi](https://github.com/FrostKiwi)  |  
| --- |  
[mrdoob](https://github.com/mrdoob) [force-pushed](https://github.com/mrdoob/three.js/compare/ee803c3490aa0125dc585588334be99cb49d0b99..f34ef7149ef8b4f90f274f3a22b08622b93de699) the  multi-bounce-ao branch from [`ee803c3`](https://github.com/mrdoob/three.js/commit/ee803c3490aa0125dc585588334be99cb49d0b99) to [`f34ef71`](https://github.com/mrdoob/three.js/commit/f34ef7149ef8b4f90f274f3a22b08622b93de699) [ Compare ](https://github.com/mrdoob/three.js/compare/ee803c3490aa0125dc585588334be99cb49d0b99..f34ef7149ef8b4f90f274f3a22b08622b93de699) [November 18, 2026 06:06](https://github.com/mrdoob/three.js/pull/35586#event-36493174130)
[mrdoob](https://github.com/mrdoob) marked this pull request as ready for review [November 18, 2026 07:52](https://github.com/mrdoob/three.js/pull/35586#event-36500876089)
### 
**[FrostKiwi](https://github.com/FrostKiwi) ** commented [Nov 18, 2026](https://github.com/mrdoob/three.js/pull/35586#issuecomment-6973754028)
Copy link  Copy Markdown   
|  Already in testing mood 👍, about to release our ThreeJS based configurator as a public service. As previously: Don't let my specific use case overshadow (heh) the general use-case. With the new AO math, environment influence is stronger, or rather AO influence is made more contrasty, thus in the medium to light shaded AO case, being almost invisible. Most importantly though, which was the case in the beginning of this branch: pitch black corners remain pitch black, no outside light leaks through, which is great. Thus it matches to the last time I reviewed this. Qualitatively: For reference, all AO I bake is done with a floor plane, thus from the get go being occluded from below. With `r187`, I am boosting environment strength by 40% to get to what I see in cycles blender. With `multi-bounce-ao`, AO influence is weaker overall in lightly / medium occluded cases. It's as if AO got an S shaped contrast curve. No more boost needed to get to roughly what I see in Blender, but image looks way contrastier, and ironically, with medium AO being less visible also less defined due to light-medium strength contact shadows being barely visible.
### Outside:
Weak shadow behing Console essentially invisible on white dialectric material.  
 | raw AO  | `r187`  | `multi-bounce-ao`  |  
| --- | --- | --- |  
### Pitch Black Corner:
No leaking. Great, pitch black stays pitch black without light leak at oblique angles, the actualy worry I had in the beginning, which would be a problem for the general use-case. But also, so contrasty, that it reveals artifacts at the near end of the AO intensity scale.  
| raw AO  | `r187`  | `multi-bounce-ao`  |  
| --- | --- | --- |  
### Automation
AO way more contrasty, thus weak occlusion on bright dielectric material is barely visible.  
| raw AO  | `r187`  | `multi-bounce-ao`  |  
| --- | --- | --- |  
 |  
### 
**[mrdoob](https://github.com/mrdoob) ** commented [Nov 18, 2026](https://github.com/mrdoob/three.js/pull/35586#issuecomment-6974861790) •
edited 
Loading
###  Uh oh! 
There was an error while loading. [Please reload this page](https://github.com/mrdoob/three.js/pull/35586).
Copy link  Copy Markdown 
Owner Author  
|  Those look better to me! You may need to adjust your environment intensity a bit though?
> No more boost needed to get to roughly what I see in Blender
💯  |  
| --- |  
[![@mrdoob](https://avatars.githubusercontent.com/u/97088?s=40&u=95046da3776175b5f3d1ad2137704cd123e04d9e&v=4)](https://github.com/mrdoob) [mrdoob](https://github.com/mrdoob) added this to the [r188](https://github.com/mrdoob/three.js/milestone/101) milestone [Nov 18, 2026](https://github.com/mrdoob/three.js/pull/35586#event-36510756120)
[mrdoob](https://github.com/mrdoob) and others added 2 commits [November 18, 2026 18:48](https://github.com/mrdoob/three.js/pull/35586#commits-pushed-8d823db)
` MeshStandardMaterial: Use multi-bounce ambient occlusion.[](https://github.com/mrdoob/three.js/pull/35586/commits/8d823db5177f2a8f5d3e659946462e8b7771d8fb "MeshStandardMaterial: Use multi-bounce ambient occlusion.

Light surfaces bounce light back into their crevices, so they darken less.
Uses the cubic fit from Jimenez et al. 2016 on both renderers, with the
diffuse albedo for indirect diffuse and the specular color for indirect specular.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>") `

```
Light surfaces bounce light back into their crevices, so they darken less.
Uses the cubic fit from Jimenez et al. 2016 on both renderers, with the
diffuse albedo for indirect diffuse and the specular color for indirect specular.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Loading
Loading status checks…
###  Uh oh! 
There was an error while loading. [Please reload this page](https://github.com/mrdoob/three.js/pull/35586).

```
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

[mrdoob](https://github.com/mrdoob) [force-pushed](https://github.com/mrdoob/three.js/compare/f34ef7149ef8b4f90f274f3a22b08622b93de699..d99fe7e22aa57c7905236b349af3f21ab200a629) the  multi-bounce-ao branch from [`f34ef71`](https://github.com/mrdoob/three.js/commit/f34ef7149ef8b4f90f274f3a22b08622b93de699) to [`d99fe7e`](https://github.com/mrdoob/three.js/commit/d99fe7e22aa57c7905236b349af3f21ab200a629) [ Compare ](https://github.com/mrdoob/three.js/compare/f34ef7149ef8b4f90f274f3a22b08622b93de699..d99fe7e22aa57c7905236b349af3f21ab200a629) [November 18, 2026 09:48](https://github.com/mrdoob/three.js/pull/35586#event-36511014539)
**[Mugen87](https://github.com/Mugen87) ** approved these changes  [ Nov 18, 2026 ](https://github.com/mrdoob/three.js/pull/35586#pullrequestreview-5955371600)
[ View reviewed changes ](https://github.com/mrdoob/three.js/pull/35586/files/d99fe7e22aa57c7905236b349af3f21ab200a629)
Hide details View details
[mrdoob](https://github.com/mrdoob) merged commit [`974e780`](https://github.com/mrdoob/three.js/commit/974e780b5d71dfae48cea8aea7c3ffdc9f798fb5) into  dev [Nov 18, 2026](https://github.com/mrdoob/three.js/pull/35586#event-36518910121)
10 checks passed 
###  Uh oh! 
There was an error while loading. [Please reload this page](https://github.com/mrdoob/three.js/pull/35586).
[mrdoob](https://github.com/mrdoob) deleted the  multi-bounce-ao  branch [November 18, 2026 11:11](https://github.com/mrdoob/three.js/pull/35586#event-36518916183)
### 
**[Mugen87](https://github.com/Mugen87) ** commented [Nov 18, 2026](https://github.com/mrdoob/three.js/pull/35586#issuecomment-6978465600)
Copy link  Copy Markdown 
Collaborator  
|  This PR breaks GTAO and VXGI. Investigating...  |  
| --- |  
### 
**[Mugen87](https://github.com/Mugen87) ** commented [Nov 18, 2026](https://github.com/mrdoob/three.js/pull/35586#issuecomment-6978688293) •
edited 
Loading
###  Uh oh! 
There was an error while loading. [Please reload this page](https://github.com/mrdoob/three.js/pull/35586).
Copy link  Copy Markdown 
Collaborator  
|  It seems the tests of [@FrostKiwi](https://github.com/FrostKiwi) are not sufficient to test this PR. It would be better to verify the change against a real AO output only. What is actually the motivation for this change? It seems in context of GTAO, the new look is as expected with this change (light-to-medium occlusion got weaker). But that means in the demo the AO mostly vanishes. All GTAO users must update their parameterizations with this change which I'm not sure is correct. The AO composition of VXGI is definitely not compatible with this PR so it is in fact broken. VXGI already contains bounced light so the effect requires linear AO.  |  
| --- |  
### 
**[mrdoob](https://github.com/mrdoob) ** commented [Nov 18, 2026](https://github.com/mrdoob/three.js/pull/35586#issuecomment-6978738554)
Copy link  Copy Markdown 
Owner Author  
| 
> All GTAO users must update their parameterizations with this change which I'm not sure is correct.
Have you tried rendering the same scenes with Blender or [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer)?  |  
| --- |  
### 
**[Mugen87](https://github.com/Mugen87) ** commented [Nov 18, 2026](https://github.com/mrdoob/three.js/pull/35586#issuecomment-6979010622)
Copy link  Copy Markdown 
Collaborator  
|  If multi-bounce AO brings the scenes closer to Ground-Truth then it's correct to adapt it. But that does not mean the integration has been done correctly in the repo so far. For now, I'll update the demo and try to figure out a different way to integrate FX based GI/AO into the materials. This is not a VXGI specific issue but a general problem of any GI technique.  |  
| --- |  
### 
**[Mugen87](https://github.com/Mugen87) ** commented [Nov 18, 2026](https://github.com/mrdoob/three.js/pull/35586#issuecomment-6979023023) •
edited 
Loading
###  Uh oh! 
There was an error while loading. [Please reload this page](https://github.com/mrdoob/three.js/pull/35586).
Copy link  Copy Markdown 
Collaborator  
|  We really need the E2E for things like GTAO or SSGI going so we can earlier detect breakage before merging.  |  
| --- |  
[![@Mugen87](https://avatars.githubusercontent.com/u/12612165?s=40&u=60c08e79904982541c82a1ea2dbb0d781a21820b&v=4)](https://github.com/Mugen87) [Mugen87](https://github.com/Mugen87) mentioned this pull request [ Nov 18, 2026 ](https://github.com/mrdoob/three.js/pull/35586#ref-pullrequest-6467625045)
[ WebGPURenderer: Add occlusion aware irradiance. #35594 ](https://github.com/mrdoob/three.js/pull/35594)
Merged 
### 
**[Mugen87](https://github.com/Mugen87) ** commented [Nov 18, 2026](https://github.com/mrdoob/three.js/pull/35586#issuecomment-6979930345)
Copy link  Copy Markdown 
Collaborator  
|  Added a note to the migration guide so users are aware of the PR: <https://github.com/mrdoob/three.js/wiki/Migration-Guide#187--188>  |  
| --- |  
### 
**[FrostKiwi](https://github.com/FrostKiwi) ** commented [Nov 19, 2026](https://github.com/mrdoob/three.js/pull/35586#issuecomment-7003389123) •
edited 
Loading
###  Uh oh! 
There was an error while loading. [Please reload this page](https://github.com/mrdoob/three.js/pull/35586).
Copy link  Copy Markdown   
| 
> Added a note to the migration guide so users are aware of the PR: <https://github.com/mrdoob/three.js/wiki/Migration-Guide#187--188>
From the link
> Increase the AO strength to compensate the effect.
Just FYI, the compensation has to be done during Asset creation, not in ThreeJS. I hope this doesn't get misread to use the built-in AO Intensity mult to increase intenity [MeshStandardMaterial.aoMapIntensity](https://threejs.org/docs/#MeshStandardMaterial.aoMapIntensity), because that's just a mult for the texture read and ThreeJS's shaders roll over the result, so you can decrease intensity, but can't increase it, because Full Occlusion will roll over to be no occlusion at all. Here in the console and the shadow it throws you can see the ringing that is caused by roll over. Of course the example is over the top, but even just a 10% percent increase of `MeshStandardMaterial.aoMapIntensity` may look ok on the asset that you have, but another asset with deep crevices may result in those crevices becoming bright. So you can't use it to increase intensity.  
 | AO Mult 1.0  | AO Mult 1.5  |  
| --- | --- |  
 |  
[![@mrdoob](https://avatars.githubusercontent.com/u/97088?s=40&u=95046da3776175b5f3d1ad2137704cd123e04d9e&v=4)](https://github.com/mrdoob) [mrdoob](https://github.com/mrdoob) mentioned this pull request [ Nov 19, 2026 ](https://github.com/mrdoob/three.js/pull/35586#ref-pullrequest-6485746539)
[ Docs: Clarify `aoMap`, `aoMapIntensity` and `lightMap` descriptions. #35616 ](https://github.com/mrdoob/three.js/pull/35616)
Merged 
### 
**[mrdoob](https://github.com/mrdoob) ** commented [Nov 19, 2026](https://github.com/mrdoob/three.js/pull/35586#issuecomment-7004245041)
Copy link  Copy Markdown 
Owner Author  
|  Updated the wiki:
>   * `MeshStandardMaterial` and `MeshPhysicalMaterial` now use multi-bounce ambient occlusion which noticeably weakens occlusion on bright and metallic surfaces for all AO sources, see [#35586](https://github.com/mrdoob/three.js/pull/35586). To compensate with screen-space AO, increase the strength of the effect (e.g. `scale` of `GTAONode` or `intensity` of `SSAONode`). To compensate with an `aoMap`, re-bake or darken the texture. Do not raise `aoMapIntensity` above `1`, its range is `[0,1]` and higher values produce artifacts in strongly occluded areas.
> 

Sounds good?  |  
| --- |  
### 
**[mrdoob](https://github.com/mrdoob) ** commented [Nov 24, 2026](https://github.com/mrdoob/three.js/pull/35586#issuecomment-7125404395)
Copy link  Copy Markdown 
Owner Author  
| 
> > All GTAO users must update their parameterizations with this change which I'm not sure is correct.
> Have you tried rendering the same scenes with Blender or [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer)?
I tasked Gemini Neon with this: [#35690](https://github.com/mrdoob/three.js/pull/35690)  |  
| --- |  
[Sign up for free](https://github.com/join?source=comment-repo) **to join this conversation on GitHub**. Already have an account? [Sign in to comment](https://github.com/login?return_to=https%3A%2F%2Fgithub.com%2Fmrdoob%2Fthree.js%2Fpull%2F35586)
###  Uh oh! 
There was an error while loading. [Please reload this page](https://github.com/mrdoob/three.js/pull/35586).
###  Labels 
None yet 
###  3 participants 
Add this suggestion to a batch that can be applied as a single commit.This suggestion is invalid because no changes were made to the code.Suggestions cannot be applied while the pull request is closed.Suggestions cannot be applied while viewing a subset of changes.Only one suggestion per line can be applied in a batch.Add this suggestion to a batch that can be applied as a single commit.Applying suggestions on deleted lines is not supported.You must change the existing code in this line in order to create a valid suggestion.Outdated suggestions cannot be applied.This suggestion has been applied or marked resolved.Suggestions cannot be applied from pending reviews.Suggestions cannot be applied on multi-line comments.Suggestions cannot be applied while the pull request is queued to merge.Suggestion cannot be applied right now. Please check back later.
You can’t perform that action at this time. 
