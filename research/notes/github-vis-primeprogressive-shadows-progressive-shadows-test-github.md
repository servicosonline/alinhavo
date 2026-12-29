---
title: 'GitHub - vis-prime/progressive-shadows: progressive-shadows test · GitHub'
id: github-vis-primeprogressive-shadows-progressive-shadows-test-github
tags:
- threejs-tecido-realismo-prova-8dc321
- soft-shadows
created: '2026-12-29T01:12:05.846546Z'
updated: '2026-12-29T01:13:30.868407Z'
source: https://github.com/vis-prime/progressive-shadows
source_domain: github.com
fetched_at: '2026-12-29T01:12:05.418544Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: ground_truth
content_type: code
deprecated: false
summary: Repositorio progressive-shadows (captor de sombra acumulada no chao); ultimo
  commit jul/2025, README aponta a versao mantida em drei-vanilla; licenca nao aparece
  na pagina capturada.
---

*Suggested by [[progressive-shadows-a-vanilla-js-implementation-of-r3f-accumulativeshadows-showc]] — repository behind the forum showcase*

[Skip to content](https://github.com/vis-prime/progressive-shadows#start-of-content)
You signed in with another tab or window. [Reload](https://github.com/vis-prime/progressive-shadows) to refresh your session. You signed out in another tab or window. [Reload](https://github.com/vis-prime/progressive-shadows) to refresh your session. You switched accounts on another tab or window. [Reload](https://github.com/vis-prime/progressive-shadows) to refresh your session. Dismiss alert
[**1** Branch](https://github.com/vis-prime/progressive-shadows/branches)[](https://github.com/vis-prime/progressive-shadows/tags)
Go to file
Open more actions menu
## Latest commit
Jul 26, 2025
[a78384b](https://github.com/vis-prime/progressive-shadows/commit/a78384bc29b2ffe5c0abea695353b429a3e8a14a) · Jul 26, 2025
## History
[68 Commits](https://github.com/vis-prime/progressive-shadows/commits/main/)
Open commit details
68 Commits
## Folders and files  
| Name  | Name  | Last commit message  | Last commit date  |  
| --- | --- | --- | --- |  
| [folder rename npm publish failed](https://github.com/vis-prime/progressive-shadows/commit/d2344aebb99c8ab73523cba98f1afcc112eb5326 "folder rename npm publish failed")  | Feb 20, 2023  |  
|   | Feb 21, 2023  |  
|   |   |   | Feb 17, 2023  |  
| [saved image remove srgb convertion](https://github.com/vis-prime/progressive-shadows/commit/8f5dae8ee1bc1cb8e2c299a8e0a8512eacb684af "saved image remove srgb convertion")  | Feb 21, 2023  |  
|   |   |   | Feb 20, 2023  |  
|   |   |   | Feb 10, 2023  |  
|   |   |   | Jul 26, 2025  |  
|   |   |   | Feb 10, 2023  |  
|   |   |   | Feb 18, 2023  |  
|   |   | [Create helpers only on first helper toggle](https://github.com/vis-prime/progressive-shadows/commit/5a3cad258fd71ae1c81962d2199949cd6d436b27 "Create helpers only on first helper toggle")  | Feb 20, 2023  |  
|   |   |   | Feb 20, 2023  |  
|   |   | [save as image option in gui](https://github.com/vis-prime/progressive-shadows/commit/5020c380876a415cde5f975c0a835965d612b849 "save as image option in gui")  | Feb 21, 2023  |  
|   |   |   | Feb 10, 2023  |  
|   |   |   | Feb 14, 2023  |  
| View all files |  
## Repository files navigation
NOTE: Updated version available here <https://github.com/pmndrs/drei-vanilla?tab=readme-ov-file#accumulativeshadows>
# progressive-shadows
A progressive/accumulative shadow catcher for three js which is a vanilla js implementation of AccumulativeShadows from react three fiber
Based on
  * LightMapping example by Zalo <https://threejs.org/examples/?q=prog#webgl_shadowmap_progressive>
  * r3F drei's Accumulative Shadows <https://github.com/pmndrs/drei/blob/master/src/core/AccumulativeShadows.tsx>
  * Development Forum post <https://discourse.threejs.org/t/progressive-lightmap-as-floor-shadow-catcher/41429>


Big thanks to drcmda/OxcaOa , r3f and three js forums
## API Reference
Class Files are available in `src` folder

```
progressiveShadows = new ProgressiveShadows(renderer, scene, { size: 4 })

```

#### After models are loaded , call clear which traverses scene and finds shadow casting meshes:

```
progressiveShadows.clear()

```

#### Move the object progressiveShadows.lightOrigin to control shadow direction:

```
progressiveShadows.lightOrigin.position.set(5,5,5)

```

#### In requestAnimationFrame loop add :

```
progressiveShadows.update(camera)

```

#### Gui for ProgressiveShadows
`guiProgressiveShadows` function can help add gui quickly for testing
## About
progressive-shadows test
### Resources
### Stars
**34** stars
### Watchers
**2** watching
### Forks
[ forks](https://github.com/vis-prime/progressive-shadows/forks)
## 
No releases published
## 
  * [**vis-prime** VishaL](https://github.com/vis-prime)


## Languages
  * [JavaScript96.1%](https://github.com/vis-prime/progressive-shadows/search?l=javascript)
  * [HTML3.4%](https://github.com/vis-prime/progressive-shadows/search?l=html)
  * [CSS0.5%](https://github.com/vis-prime/progressive-shadows/search?l=css)


You can’t perform that action at this time. 
