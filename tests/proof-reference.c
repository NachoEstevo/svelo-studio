// Optional native reference for tests/proof-labs.mjs. This program uses
// Little CMS directly and is independent of the WebAssembly adapter.
#include <lcms2.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(int argc,char **argv) {
    if (argc!=5) return 1;
    cmsHPROFILE source;
    if (!strcmp(argv[2],"display-p3")) {
        unsigned char bytes[480];
        if (fread(bytes,1,sizeof(bytes),stdin)!=sizeof(bytes)) return 2;
        source=cmsOpenProfileFromMem(bytes,sizeof(bytes));
    } else source=cmsCreate_sRGBProfile();
    cmsHPROFILE paper=cmsOpenProfileFromFile(argv[1],"r");
    if (!source||!paper) return 3;
    cmsUInt32Number intent=atoi(argv[3]);
    cmsUInt32Number back=atoi(argv[4])?INTENT_ABSOLUTE_COLORIMETRIC:INTENT_RELATIVE_COLORIMETRIC;
    cmsHTRANSFORM x=cmsCreateProofingTransform(source,TYPE_RGB_16,source,TYPE_RGB_16,paper,intent,back,
        cmsFLAGS_SOFTPROOFING|cmsFLAGS_BLACKPOINTCOMPENSATION);
    if (!x) return 4;
    cmsUInt16Number input[3*512],output[3*512];
    size_t count;
    while ((count=fread(input,6,512,stdin))) {
        cmsDoTransform(x,input,output,(cmsUInt32Number)count);
        if (fwrite(output,6,count,stdout)!=count) return 5;
    }
    cmsDeleteTransform(x);
    cmsCloseProfile(source);
    cmsCloseProfile(paper);
    return 0;
}
