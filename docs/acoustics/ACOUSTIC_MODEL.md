# From a floor plan to an estimated level

The model compares layouts on a horizontal plane. It assumes independent sources and uses spherical spreading. Values are illustrative relative levels in dB. They cannot establish exposure, intelligibility or calibrated sound pressure.

## Sample a receiver

With $C$ columns and $R$ rows in a room of width $W$ and depth $D$, the receiver at zero-based column $c$ and row $r$ has coordinates

$$
p_{c,r} = ((c+0.5)W/C, (r+0.5)D/R).
$$

X increases rightwards, Y downwards. The wire index is $rC+c$. The rectangle defines the raster even for a custom room. The outline includes its edges. Exterior samples and closed box or column footprints are masked. In a concave room even two interior points can be separated by exterior space. A proper boundary crossing rejects a path. For paths touching vertices, [geometry.cpp](../../backend/src/domain/geometry.cpp) also checks the open intervals between contacts.

## Follow one path

Let $L_1$ be the hypothetical source level at one metre. For total path length $d$ in metres, directional loss $A$, insertion loss $I$ and reflection loss $B$, the path contributes

$$
L_p = L_1 - 20\log_{10}(\max(1,d)) - A - I - B.
$$

The floor prevents a singularity at the source. Free mode sets all three losses to zero and uses direct paths only. Direct mode enables $A$ and $I$. Geometry still masks samples and constrains visibility in free mode. Disabled sources never contribute.

In advanced modes the departure bearing comes from atan2 using the source-to-receiver vector, or the source-to-bounce vector. Subtract azimuth and take the remainder modulo 360° to obtain the shortest signed offset $\Delta$. Beam width $b$ and cap $a$ give

$$
A = a\left(1-2^{-(2\Delta/b)^2}\right).
$$

At half the beam width the loss is half the cap. A 360° beam and a coincident target each give zero loss. This smooth pattern is an illustration, without measured polar data.

Each crossed wall adds its loss. A traversed solid adds one loss per leg, even with two faces. Tangencies, collinear travel and endpoint-only wall contacts contribute none. Values come from the numeric fields. Material names are editing presets.

## Construct a single reflection

[Propagation](../../backend/src/domain/propagation.cpp) projects the source $s$ onto the infinite line through each eligible segment. For endpoints $a,b$, let $v=b-a$. The image is

$$
f=a+v\frac{(s-a)\cdot v}{v\cdot v},\qquad s'=2f-s.
$$

Intersect the image-to-receiver segment with the finite mirror. Accept an interior intersection on both segments only. Reject grazing, corner, invisible and solid-occupied bounces. Coincident bounce points count once per source. Boundaries use the common boundary loss. A reflective interior wall supplies its own loss. Both legs must be visible and both pay insertion losses. Distance attenuation uses their combined length once.

## Combine paths

$$
L=10\log_{10}\left(\sum_p 10^{L_p/10}\right).
$$

The rectangular free-field kernel uses $10^{L_1/10}/\max(1,d^2)$ directly. The general kernel scales by the strongest path $M$ seen so far, returning $M+10\log_{10}\sum_p 10^{(L_p-M)/10}$. This keeps weak paths representable when many objects attenuate every leg. No valid contribution produces JSON null. Extrema skip nulls. Zero and negative levels remain numeric.

## Check a result by hand

In **Reference room** the 6 × 2 m rectangle has three columns, two rows and a 90 dB source at (1, 0.5). The first centre coincides with the source. At (5, 1.5), squared distance is 17 and the result is $90-10\log_{10}(17)=77.69551$ dB.

| y / x | 1 m | 3 m | 5 m |
|---|---:|---:|---:|
| 0.5 m | 90.00 | 83.98 | 77.96 |
| 1.5 m | 90.00 | 83.01 | 77.70 |

The listener uses [bilinear interpolation](../../frontend/src/app/features/floor-plan/geometry.ts) of the displayed dB grid, extending the nearest centre to the wall. Any missing sample with positive weight makes the reading unavailable. The Paths overlay queries exact geometry, so an interpolated reading near a masked edge may be unavailable even when a path exists.

The WebGL scene adds visual height only. The model omits phase, interference, diffraction, frequency response, multiple bounces, vertical propagation and measured materials.
