// Each proof gets its own disposable worker and Wasm instance.
#include <lcms2.h>
#include <stdlib.h>
#include <string.h>

static int is_alarm(const unsigned char *pixel, unsigned bytes, int magenta) {
    unsigned short max = bytes == 2 ? 65535 : 255;
    const unsigned short *words = (const unsigned short *)pixel;
    for (unsigned j = 0; j < 3; j++) {
        unsigned short value = bytes == 2 ? words[j] : pixel[j];
        if (value != ((j == 1) != magenta ? max : 0)) return 0;
    }
    return 1;
}

// Source RGB -> paper or monitor -> same RGB. The host provides the studio's
// Display P3 ICC when requested. An absent source profile selects standard sRGB.
int proof(const unsigned char *icc, unsigned length, const unsigned char *rgb,
          unsigned char *rgba, unsigned count, int intent, int bpc, int paper, int monitor,
          const unsigned char *source_icc, unsigned source_length, int depth) {
    if (!count || count > 1048576 || (depth != 8 && depth != 16)) return 1;
    int code = 1;
    cmsHPROFILE output = cmsOpenProfileFromMem(icc, length);
    cmsHPROFILE source = NULL;
    cmsHTRANSFORM simulation = NULL, gamut = NULL;
    unsigned char *temp = NULL;
    if (!output || cmsGetDeviceClass(output) != (monitor ? cmsSigDisplayClass : cmsSigOutputClass)) goto done;

    code = 2;
    source = source_length ? cmsOpenProfileFromMem(source_icc, source_length) : cmsCreate_sRGBProfile();
    if (!source || cmsGetColorSpace(source) != cmsSigRgbData) goto done;
    unsigned bytes = depth / 8;
    temp = malloc(3 * count * bytes);
    if (!temp) goto done;

    code = 3;
    cmsUInt32Number format = depth == 16 ? TYPE_RGB_16 : TYPE_RGB_8;
    int flags = cmsFLAGS_SOFTPROOFING | (bpc ? cmsFLAGS_BLACKPOINTCOMPENSATION : 0);
    int back = paper ? INTENT_ABSOLUTE_COLORIMETRIC : INTENT_RELATIVE_COLORIMETRIC;
    simulation = cmsCreateProofingTransform(source, format, source, format, output, intent, back, flags);
    if (!simulation) goto done;
    cmsDoTransform(simulation, rgb, temp, count);
    cmsDeleteTransform(simulation);
    simulation = NULL;
    for (unsigned n = 0; n < count; n++)
        memcpy(rgba + 4*n*bytes, temp + 3*n*bytes, 3*bytes);

    // Two alarm colors distinguish gamut warnings from a real magenta or
    // green patch. Repeated bytes encode exactly 1/3 and 2/3 at both depths.
    code = 4;
    gamut = cmsCreateProofingTransform(source, format, source, format, output, intent, back,
                                       flags | cmsFLAGS_GAMUTCHECK | cmsFLAGS_NOCACHE);
    if (!gamut) goto done;
    cmsUInt16Number alarm[cmsMAXCHANNELS] = {65535,0,65535};
    cmsSetAlarmCodes(alarm);
    cmsDoTransform(gamut, rgb, temp, count);
    for (unsigned n = 0; n < count; n++)
        memset(rgba + (4*n+3)*bytes, is_alarm(temp+3*n*bytes, bytes, 1) ? (monitor ? 85 : 170) : 0, bytes);
    alarm[0] = alarm[2] = 0;
    alarm[1] = 65535;
    cmsSetAlarmCodes(alarm);
    cmsDoTransform(gamut, rgb, temp, count);
    for (unsigned n = 0; n < count; n++)
        if (!is_alarm(temp+3*n*bytes, bytes, 0)) memset(rgba+(4*n+3)*bytes, 0, bytes);
    code = 0;

done:
    free(temp);
    if (gamut) cmsDeleteTransform(gamut);
    if (simulation) cmsDeleteTransform(simulation);
    if (output) cmsCloseProfile(output);
    if (source) cmsCloseProfile(source);
    return code;
}
