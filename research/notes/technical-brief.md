---
title: Technical Brief
id: technical-brief
tags:
- threejs-tecido-realismo-prova-8dc321
- fabric-surface
created: '2026-12-29T01:07:50.974156Z'
updated: '2026-12-29T01:15:27.396791Z'
source: https://developer.download.nvidia.com/whitepapers/2006/Mipmapping_Normal_Maps.pdf
source_domain: developer.download.nvidia.com
fetched_at: '2026-12-29T01:07:50.973156Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: institutional
content_type: paper
deprecated: false
summary: 'Toksvig (NVIDIA 2004): the shortening of a mip-averaged normal |Na| measures
  normal variance (sigma^2 = (1-|Na|)/|Na|) and should widen and dim the specular
  highlight instead of being renormalised away.'
raw_file: raw/technical-brief.pdf
---

Technical Brief  
Mipmapping Normal Maps  
 
 
 
 


---

 
 
TB-01256-001_v01 
 
i 
04/20/04 
 
Table of Contents 
Mipmapping Normal Maps By Michael Toksvig ........................................................................ 1 
Abstract........................................................................................................................... 1 
Estimating Normal Variation .............................................................................................. 1 
Eliminating Aliasing of Specular Highlights .......................................................................... 2 
Implementation................................................................................................................ 4 
Free Gloss Maps ............................................................................................................... 6 
Anti-aliasing Specular Highlights from Interpolated Normals ................................................. 6 
Environment Maps............................................................................................................ 6 
References....................................................................................................................... 7 
 
 
 
 


---

 
 
TB-00xxx-001_v01 
 
1 
4/26/2004 
 
Mipmapping Normal Maps 
by Michael Toksvig 
Abstract 
The result of averaging or interpolating unit normals is less than unit length unless all 
normals within the footprint happen to be identical. Most algorithms simply 
renormalize, but this paper explores how the shortening can be used as a measure of 
normal variation to eliminate the common problem of strobing/sparkling noise due 
to aliasing of specular highlights. 
 
 
Figure 1.   With aliasing (left) and without (right) 
A very inexpensive implementation that simply substitutes a power function with a 
2D texture lookup is presented. Other applications of the technique, such as free 
gloss mapping, are also discussed. 
Estimating Normal Variation 
Clearly the shortened normal does not encapsulate all information about how 
normals vary within the footprint. 
An average normal with length      could indicate a highly anisotropic distribution 
with two groups of normals, each 30 degrees from the average, in opposite 
directions. Or the distribution could be completely isotropic with normals arranged 
in a cone 
A good middle ground is to assume a Gaussian distribution of the angular deviation, 
α with a standard deviation of    . Figure 1 shows the length of the average normal 
as a function of the standard deviation: 
σ
4
3


---

Submitted to the Journal of Graphics Tools 
Mipmapping Normal Maps 
 
 
 
 
 
 
TB-01256-001_v01 
 
2 
04/20/04 
 
 
1
2
3
4
5
dev
0.2
0.4
0.6
0.8
1
Na
 
Figure 2.       as Function of Standard Deviation, (Red), and 
Approximation (Green) 
It can be seen that a Gaussian distribution will never produce a very short average 
normal, whereas in practice, arbitrarily short average normals may be observed in 
extreme cases. We therefore use the following approximation (order      Taylor 
approximation of reciprocal) with more desirable asymptotic behavior (green in 
Figure 2): 
a
a
a
N
N
N
−
=
⇔
+
=
1
1
1
2
2
σ
σ
 
 (1) 
So given a normal that has been shortened by averaging across a normal-map 
footprint, we can readily estimate the standard deviation,   , of the contributing 
normals using the above formula 
Eliminating Aliasing of Specular 
Highlights 
One way to exploit this information is to eliminate the aliasing of specular highlights 
on bump-mapped surfaces, which is often quite objectionable. This problem has been 
addressed using less affordable techniques, e.g. in [Fournier 92] and [Shilling 97]. 
Traditionally, specular highlights are calculated using the renormalized average 
normal, e.g. like so like so for Blinn-Phong1:  
s
a
a
N
H
N






⋅
 , 
(2) 
where H is the half-angle vector, and  s is the shininess exponent [Blinn 77]. 
                                                     
1 The technique is trivially applicable to Phong and other lighting models as well 
3
σ
a
N
σ


---

Submitted to the Journal of Graphics Tools 
Mipmapping Normal Maps 
 
 
 
 
 
 
TB-01256-001_v01 
 
3 
04/20/04 
 
Ideally, however, you would want to sum the power function for each normal,      , in 
the normal-map footprint, like so: 
(
)
∑
⋅
footprint
s
i H
N
  
(3) 
Since the power function does not combine linearly, the approximation in (2) 
deteriorates as the variation among the normals increases 
A better approximation can be obtained by combining the bell curve from the 
shininess exponent, s , with the bell curve from the Gaussian distribution of normals. 
Convolving the two functions directly would expand the support to encompass the 
entire sphere (and is quite an unsightly expression). Instead we approximate the 
combined functions with a new power function. 
The shininess exponent, 's , for the combined bell curves is derived by 
approximating both curves with Gaussian distributions on a plane. 
To approximate the power function with a Gaussian, we use: 
                        and therefore                                       , where 
  (4) 
 As can be seen from the radial plot in Figure 3, this approximation is pretty good, 
especially as   grows:  
 
0
0.2
0.4
0.6
0.8
1
 
Figure 3. Radial Plot of Cosine (red) and Gaussian (green) for 
1
=
s
 (wide) and 
40
=
s
 (narrow lobe) 
It is well known that convolving two Gaussians on a plane with standard deviations 
σ and       will yield another Gaussian with a larger standard deviation     that can be 
derived from                          . Using (4) twice, we have: 
s
s
σ
's
σ
2
2
2
'
s
s
σ
σ
σ
+
=
2
1
−
= s
s
σ
2
2
2
2
2
cos
s
a
a
e
e
s
s
σ
α
−
−
=
≈
2
2
cos
α
α
−
≈e
i
N


---

Submitted to the Journal of Graphics Tools 
Mipmapping Normal Maps 
 
 
 
 
 
 
TB-01256-001_v01 
 
4 
04/20/04 
 
s
s
s
s
s
2
2
1
1
'
1
'
1
σ
σ
+
=
⇔
+
=
  
(5) 
For convenience, we introduce a “Toksvig factor”,    , the factor by which the 
original shininess exponent, s , is to be scaled down: 
(
)
a
a
a
t
N
s
N
N
s
f
−
+
=
+
=
1
1
1
2
σ
 
(6) 
To preserve energy, the intensity of the widened highlight needs to be scaled down, 
too, so using: 
1
2
cos
+
=
∫
s
d
hemisphere
s
π
α
α
 
(7) 
we find the following expression for the specular component: 
s
f
a
a
t
t
N
H
N
s
s
f






⋅
+
+
1
1
, 
(8) 
which is just the Blinn-Phong expression with a lower exponent and a scale factor. 
If the length of the average normal,       is low (the normals vary a lot), the Toksvig 
factor,     , will be close to 0. This makes the specular highlight wider and fainter 
making the surface appear more dull. Conversely, if        is close to 1 (the normals 
within the footprint are pretty much in agreement),     is close to 1 and the surface is 
unchanged. 
Implementation 
In hardware, traditional specular exponentiation is often accomplished using a table 
lookup in a 1D texture (one table per exponent). 
In pseudo code, this looks roughly like: 
Look up   in normal-map 
Renormalize:    
Compute   
Look up result in 1D table using   
To eliminate aliasing, replace with this code: 
Look up   in normal-map 
Compute  
Compute   
Look up result in 2D table using      and   
The 2D table texture contains the expression from (8) expressed in terms of 
and           : 
a
a
N
N
tf
a
N
tf
a
N
tf
a
a N
N ⋅
H
Na ⋅
H
Na ⋅
a
a N
N ⋅
H
N ⋅
H
N ⋅
a
N
=
N
a
N
H
Na ⋅
a
a N
N ⋅


---

Submitted to the Journal of Graphics Tools 
Mipmapping Normal Maps 
 
 
 
 
 
 
TB-01256-001_v01 
 
5 
04/20/04 
 
s
f
a
a
a
t
t
N
N
H
N
s
s
f








⋅
⋅
+
+
1
1
       where  
(
)
a
a
a
a
a
a
t
N
N
s
N
N
N
N
f
⋅
−
+
⋅
⋅
=
1
 
(9) 
 
Note that the row corresponding to                 is identical to the 1D table texture, and 
that the row corresponding to                 is constant        . 
Also note that          can never be greater than            , so 1/3 of the texture will 
never be accessed 
Finally note that the intensity of the highlight is sensitive to the error in the length of 
the average normal. Figure 4 shows the relative intensity of the highlight as a 
function of the length of the average normal.  
 
0.2
0.4
0.6
0.8
1
Na
0.2
0.4
0.6
0.8
1
I
 
Figure 4. Relative Intensity of Highlight for  
s = 1 (red) and s = 40 (blue) 
The derivative of the relative intensity with respect to       , i.e. the sensitivity to error 
in        is: 
(
)
(
)
(
)
2
2
1
1
a
a
N
s
N
s
s
−
+
+
  
(10) 
For           , this expression becomes        , which suggests that high specular 
exponents require high precision normal maps. 
Alternatively, the effect can be phased out as         approaches 1 where the signal-to-
noise ratio goes down. This, too, can be encoded in the 2D table texture. For 
example, if the normals are represented using 8-bit signed components, the error in 
        is                       , and the error in the relative intensity is therefore 0.0068 times 
the expression in (10).  In the areas where this error exceeds some threshold, the 
expression in (9) is replaced with: 
aliased
error
threshold
d
antialiase
error
threshold



−
+ 1
 
(11) 
s
+
1
1
1
=
⋅
a
a N
N
0
=
⋅
a
a N
N
H
Na ⋅
a
a N
N ⋅
a
N
a
N
1
=
a
N
a
N
a
N
0068
.0
2
127
3 ≈
⋅
s
s
+
1
2


---

Submitted to the Journal of Graphics Tools 
Mipmapping Normal Maps 
 
 
 
 
 
 
TB-01256-001_v01 
 
6 
04/20/04 
 
where antialiased is the expression in (9) and aliased is the traditional formula 
Free Gloss Maps 
One thing to notice is that varying the shininess exponent across a surface comes for 
free when applying this technique: Simply putting shorter-than-unit normals in one 
area of the base normal-map will make that area appear duller. Using (6), it can be 
seen that a shininess of s , which must be smaller than the maximum shininess,     is 
achieved when the normal in the base normal-map is scaled by: 
s
s
s
s
s
s
−
+
0
0
0
 
(12) 
 
Anti-aliasing Specular Highlights 
from Interpolated Normals 
A variation of exploiting the shortening effect can also be applied to interpolated (i.e. 
not normal-mapped) normals, which show related aliasing artifacts. This technique 
involves creating a cube-map similar to a renormalization cube-map (each direction 
maps to a unit normal in that direction), but mipmapped without renormalization. 
Looking the interpolated normal up in this cube-map will produce a normal that has 
been shortened according to the rate of change in the original normal. This 
shortened normal is used in the same way as      above to make highlights wider and 
fainter when the normal varies greatly. 
 
Environment Maps 
Another variation can be applied when using environment maps (as suggested by 
Cass Everitt). When a ray is reflected in a normal mapped surface, the standard 
deviation of the normals within the footprint will be propagated to the reflection, 
thereby blurring the reflected image. This effect can be modeled by computing lod 
for the environment map as a function of           . 
 
0s
a
N
σ
2
log


---

Submitted to the Journal of Graphics Tools 
Mipmapping Normal Maps 
 
 
 
 
 
 
TB-01256-001_v01 
 
7 
04/20/04 
 
References 
[Fournier 92] A. Fournier, Filtering Normal Maps and Creating Multiple Surfaces, 
Technical Report TR-92-41, Department of Computer Science, University of British 
Columbia, Vancouver, British Columbia, 1992 
[Shilling 97] A. Schilling, Towards Real-Time Photorealistic Rendering: Challenges 
and Solutions, Proceedings of the 1997 SIGGRAPH /Eurographics Workshop on 
Graphics Hardware, pages 7-15, 1997 
[Blinn 77] James F. Blinn, Models of Light Reflection for Computer Synthesized 
Pictures, Proceedings of the 4th Annual Conference on Computer Graphics and 
Interactive Techniques, p. 192-198, July 20-22, 1977, San Jose, California 
[Dominé 03] Sébastien Dominé, Canonical Shaders for Optimal Performance, 
Australian Game Developers Conference 2003  
 
 


---

 
NVIDIA Corporation 
2701 San Tomas Expressway 
Santa Clara, CA 95050 
www.nvidia.com 
Notice 
ALL NVIDIA DESIGN SPECIFICATIONS, REFERENCE BOARDS, FILES, DRAWINGS, 
DIAGNOSTICS, LISTS, AND OTHER DOCUMENTS (TOGETHER AND SEPARATELY, “MATERIALS”) 
ARE BEING PROVIDED “AS IS." NVIDIA MAKES NO WARRANTIES, EXPRESSED, IMPLIED, 
STATUTORY, OR OTHERWISE WITH RESPECT TO THE MATERIALS, AND EXPRESSLY DISCLAIMS 
ALL IMPLIED WARRANTIES OF NONINFRINGEMENT, MERCHANTABILITY, AND FITNESS FOR A 
PARTICULAR PURPOSE. 
Information furnished is believed to be accurate and reliable. However, NVIDIA Corporation 
assumes no responsibility for the consequences of use of such information or for any 
infringement of patents or other rights of third parties that may result from its use. No license is 
granted by implication or otherwise under any patent or patent rights of NVIDIA Corporation. 
Specifications mentioned in this publication are subject to change without notice. This 
publication supersedes and replaces all information previously supplied. NVIDIA Corporation 
products are not authorized for use as critical components in life support devices or systems 
without express written approval of NVIDIA Corporation. 
 
Trademarks 
NVIDIA and the NVIDIA logo are trademarks or registered trademarks of NVIDIA Corporation in 
the United States and other countries. Other company and product names may be trademarks of 
the respective companies with which they are associated.  
 
Copyright 
© 2004 by NVIDIA Corporation. All rights reserved 
