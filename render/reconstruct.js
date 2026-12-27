// Include bilinear support beyond the outermost donor. The same radius applies
// to the visible photo, each repaired spot and each shifted fringe plane.
const maxRadius = 24
export const reconstructionHalo = maxRadius + 1

export const reconstructionShader = `
// Work relative to each channel's own sensor limit, before the profile
// matrix. Surviving channels carry the brightness and texture of the center.
vec3 reconstruct(vec2 uv, vec3 raw, vec2 redOffset, vec2 blueOffset) {
    vec3 v = raw / sensorLimit;
    if (max(v.r,max(v.g,v.b)) <= .997) return vec3(0.);
    vec3 clipped = smoothstep(vec3(.997),vec3(.999),v);
    vec3 reliable = smoothstep(vec3(.006),vec3(.03),v)*(1.-smoothstep(vec3(.94),vec3(.992),v));
    vec3 guide = reliable*v;
    float signal = dot(guide,guide);
    if (signal < .0004) return vec3(0.);

    vec3 weight = vec3(0.), sum = vec3(0.), sumSquares = vec3(0.);
    float radius = clamp(round(min(sourceSize.x,sourceSize.y)/220.),8.,${maxRadius}.);
    for (int ring=0; ring<4; ++ring) {
        float stepSize = ring==0 ? 1. : ring==1 ? 3. : ring==2 ? round(radius*.5) : radius;
        for (int i=0; i<9; ++i) {
            if (i==4) continue;
            vec2 direction = vec2(i%3-1,i/3-1);
            vec2 p = uv + direction*stepSize/sourceRect.zw;
            if (any(lessThan(p,vec2(0.))) || any(greaterThan(p,vec2(1.)))) continue;
            vec3 n = textureLod(photo,p,0.).rgb;
            if (lensFringe.x!=0. || lensFringe.y!=0.)
                n.rb = vec2(textureLod(photo,p+redOffset,0.).r,textureLod(photo,p+blueOffset,0.).b);
            n /= sensorLimit;
            if (any(greaterThan(n*step(vec3(.01),reliable),vec3(.985)))) continue;

            // Least-squares exposure ratio on the common channels. Reject
            // changes in their color direction and large brightness jumps.
            vec3 basis = reliable*n;
            float ratio = dot(guide,basis)/max(dot(basis,basis),.0001);
            vec3 residual = guide-ratio*basis;
            float quality = 1.-smoothstep(.0004,.012,dot(residual,residual)/signal);
            quality *= 1.-smoothstep(2.,4.,ratio);
            vec3 estimate = n*ratio;
            vec3 support = smoothstep(vec3(.2),vec3(.7),n)*(1.-smoothstep(vec3(.97),vec3(.995),n));
            support *= smoothstep(vec3(.94),vec3(1.),estimate)*quality/(1.+float(ring)*.5);
            vec3 delta = clamp(estimate-v,0.,1.);
            sum += support*delta;
            sumSquares += support*delta*delta;
            weight += support;
        }
    }
    vec3 divisor = max(weight,vec3(.0001));
    vec3 mean = sum/divisor;
    vec3 variance = max(vec3(0.),sumSquares/divisor-mean*mean);
    vec3 trust = smoothstep(vec3(.3),vec3(1.2),weight)/(1.+variance*32.);
    return reconstruction*sensorLimit*clipped*trust*mean;
}
`
