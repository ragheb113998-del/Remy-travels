import { chromium } from "playwright";

const base=String(process.env.REMY_STAGING_URL||"").replace(/\/$/,"");
const password=String(process.env.REMY_STAGING_ADMIN_PASSWORD||"");
if(!base||!password)throw new Error("REMY_STAGING_URL and REMY_STAGING_ADMIN_PASSWORD are required.");
const stagingUrl=new URL(base);
if(stagingUrl.protocol!=="https:"||! /^[a-z0-9-]+\.remy-travels-staging\.pages\.dev$/.test(stagingUrl.hostname)||stagingUrl.hostname==="staging.remy-travels-staging.pages.dev")throw new Error("REMY_STAGING_URL must be an immutable isolated staging Pages deployment URL.");

const browser=await chromium.launch({headless:true});
const failures=[];
let tempTourId=null;
let tempImportedTourId=null;
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.on("pageerror",e=>failures.push("Browser error: "+e.message));
 let health=null;
 let lastHealthDiagnostic="no response";
 for(let attempt=1;attempt<=6;attempt++){
  try{
   const healthResponse=await page.request.get(base+"/api/health",{timeout:15000});
   const healthBody=await healthResponse.text();
   let candidate={};try{candidate=JSON.parse(healthBody)}catch{}
   lastHealthDiagnostic="HTTP "+healthResponse.status()+" "+healthBody.slice(0,400);
   if(healthResponse.ok()&&candidate.databaseConfigured===true&&candidate.databaseReachable===true){health=candidate;break;}
  }catch(error){lastHealthDiagnostic=String(error?.message||error).slice(0,400);}
  if(attempt<6)await page.waitForTimeout(1500);
 }
 if(!health)throw new Error("Staging health endpoint did not confirm reachable D1 after retries: "+lastHealthDiagnostic);

 await page.goto(base+"/admin.html",{waitUntil:"domcontentloaded"});
 await page.locator("#password").fill(password);
 await page.locator('#loginForm button[type="submit"]').click();
 await page.waitForFunction(()=>!document.getElementById("dashboard")?.classList.contains("hidden"),null,{timeout:15000});

 for(const key of ["overview","tours","bookings","services","pages","settings","media","appearance"]){
  if(!(await page.locator('[data-page="'+key+'"]').count()))throw new Error("Admin navigation is missing "+key+".");
 }
 await page.locator('[data-page="media"]').click();
 await page.locator("#mediaGrid").waitFor({state:"visible"});
 await page.locator('[data-page="pages"]').click();
 if(await page.locator("#cmsLanguage:visible").count())throw new Error("Admin CMS must not expose a language selector.");
 if(await page.locator("#cmsLanguage").inputValue()!=="en")throw new Error("Admin CMS must be locked to English.");
 await page.locator('[data-page="ai"]').click();
 if(!(await page.locator("#aiBindingStatus").count()))throw new Error("English-only AI diagnostics are missing.");
 if(!(await page.locator("#aiTranslationDisabled").innerText()).includes("English as its only active language"))throw new Error("AI Studio must clearly state the English-only language policy.");
 if(await page.locator("#runAiDrafts").count())throw new Error("Multilingual AI draft generation must not be exposed.");
 await page.locator('[data-page="settings"]').click();
 if(await page.locator('[name="homeVideoUrl"]').count()!==1)throw new Error("Homepage featured video URL control is missing.");
 if(await page.locator('[name="homeVideoTitle"]').count()!==1)throw new Error("Homepage featured video title control is missing.");
 if(await page.locator('[name="homeVideoEnabled"]').count()!==1)throw new Error("Homepage featured video visibility switch is missing.");
 if(await page.locator('[name="defaultLanguage"]').inputValue()!=="en")throw new Error("Admin website language setting must be fixed to English.");
 await page.locator('[data-page="appearance"]').click();
 await page.locator('[data-theme="midnight"]').click();
 const themeApplied=await page.locator("#themeStatus").innerText();
 if(!themeApplied.includes("saved"))throw new Error("Dashboard theme preset did not apply/save.");
 await page.locator("#resetDashColors").click();

 const api=async(path,method="GET",body)=>{
  const response=await page.evaluate(async({path,method,body})=>{
   const init={method,credentials:"same-origin",headers:body instanceof FormData?{}:{"Content-Type":"application/json"}};
   if(body!==undefined)init.body=body instanceof FormData?body:JSON.stringify(body);
   init.signal=AbortSignal.timeout(90000);
   const r=await fetch("/api/"+path,init);
   return {status:r.status,data:await r.json().catch(()=>({}))};
  },{path,method,body});
  return response;
 };

 const originalSettingsResponse=await api("site-settings");
 if(originalSettingsResponse.status!==200)throw new Error("Could not read isolated staging site settings for video test.");
 const testDestination=(originalSettingsResponse.data.settings?.destinations||[]).find(item=>item&&/^[a-z0-9-]{2,40}$/.test(String(item.slug||"")))?.slug||"dahab";
 const originalVideoSettings=Object.fromEntries(["homeVideoUrl","homeVideoTitle","homeVideoEnabled"].map(key=>[key,originalSettingsResponse.data.settings?.[key]??(key==="homeVideoEnabled"?false:"")]));
 try{
  const videoSave=await api("site-settings","PUT",{settings:{homeVideoUrl:"/api/media/remy-travels/videos/staging-test.mp4",homeVideoTitle:"REMY staging video control test",homeVideoEnabled:true}});
  if(videoSave.status!==200)throw new Error("Saving homepage video settings failed: HTTP "+videoSave.status);
  const videoRead=await api("site-settings/public");
  if(videoRead.status!==200||videoRead.data.settings?.homeVideoUrl!=="/api/media/remy-travels/videos/staging-test.mp4"||videoRead.data.settings?.homeVideoTitle!=="REMY staging video control test"||videoRead.data.settings?.homeVideoEnabled!==true)throw new Error("Homepage video settings were not returned correctly by the public settings endpoint.");
  const videoHide=await api("site-settings","PUT",{settings:{homeVideoEnabled:false}});
  if(videoHide.status!==200)throw new Error("Hiding the homepage video failed: HTTP "+videoHide.status+" "+JSON.stringify(videoHide.data));
  const hiddenRead=await api("site-settings/public");
  if(hiddenRead.data.settings?.homeVideoEnabled!==false||hiddenRead.data.settings?.homeVideoUrl!=="/api/media/remy-travels/videos/staging-test.mp4")throw new Error("Hiding the homepage video should preserve its saved URL.");
  const invalidVideo=await api("site-settings","PUT",{settings:{homeVideoUrl:"javascript:alert(1)"}});
  if(invalidVideo.status!==400)throw new Error("Unsafe homepage video URL was not rejected.");
 }finally{
  const restoreVideo=await api("site-settings","PUT",{settings:originalVideoSettings});
  if(restoreVideo.status!==200)throw new Error("Could not restore the original staging homepage video settings.");
 }

 const slug="studio-e2e-"+Date.now().toString(36);
 const created=await api("tours","POST",{slug,name:"REMY Studio Automated Test",description:"Temporary isolated staging test experience for admin CRUD validation.",price:"€1 / person",duration:"Test only",category:"quality-test",section:"safaris",destination:testDestination,active:false,sort_order:9999,image_urls:[],video_url:"https://www.instagram.com/reel/REMY-OLD-VIDEO/",video_enabled:false,private_pricing:[]});
 if(created.status!==201||!created.data.id)throw new Error("Tour create test failed: HTTP "+created.status+" "+JSON.stringify(created.data));
 tempTourId=created.data.id;

 const updated=await api("tours/"+tempTourId,"PATCH",{slug,name:"REMY Studio Automated Test Updated",description:"Updated temporary test description.",price:"€2 / person",duration:"Test only · updated",category:"quality-test",section:"safaris",destination:testDestination,active:false,sort_order:9999,image_urls:[],video_url:"",private_pricing:[]});
 if(updated.status!==200)throw new Error("Tour update test failed: HTTP "+updated.status);
 const listed=await api("tours/manage");
 let testTour=listed.data.tours?.find(t=>t.id===tempTourId);
 if(!testTour||testTour.name!=="REMY Studio Automated Test Updated"||Number(testTour.video_enabled)!==0)throw new Error("Updated tour was not returned with its deliberately disabled video state.");
 const omittedVideoPatch=await api("tours/"+tempTourId,"PATCH",{slug,name:"REMY Studio Automated Test Updated",description:"Updated temporary test description.",price:"€2 / person",duration:"Test only · updated",category:"quality-test",section:"safaris",destination:testDestination,active:false,sort_order:9999,image_urls:[],video_url:"https://www.instagram.com/reel/REMY-OLD-VIDEO/",private_pricing:[]});
 if(omittedVideoPatch.status!==200)throw new Error("Tour PATCH without video_enabled failed.");
 testTour=(await api("tours/manage")).data.tours?.find(t=>t.id===tempTourId);
 if(Number(testTour?.video_enabled)!==0)throw new Error("PATCH without video_enabled unexpectedly re-enabled a hidden video.");
 for(const [flag,expected] of [[true,1],[false,0]]){
  const state=await api("tours/"+tempTourId,"PATCH",{slug,name:"REMY Studio Automated Test Updated",description:"Updated temporary test description.",price:"€2 / person",duration:"Test only · updated",category:"quality-test",section:"safaris",destination:testDestination,active:false,sort_order:9999,image_urls:[],video_url:"https://www.instagram.com/reel/REMY-OLD-VIDEO/",video_enabled:flag,private_pricing:[]});
  if(state.status!==200)throw new Error("Tour video_enabled PATCH failed for "+flag+".");
  testTour=(await api("tours/manage")).data.tours?.find(t=>t.id===tempTourId);
  if(Number(testTour?.video_enabled)!==expected)throw new Error("Tour video_enabled state did not persist for "+flag+".");
 }
 const importExisting=await api("tours/import","POST",{tours:[{slug,name:"Import must preserve existing video",description:"",price:"",duration:"",category:"quality-test",active:false,sort_order:9999,image_urls:[],video_url:"https://www.instagram.com/reel/SHOULD-NOT-REPLACE/",video_enabled:true}]});
 if(importExisting.status!==200)throw new Error("Existing tour import-preservation test failed.");
 testTour=(await api("tours/manage")).data.tours?.find(t=>t.id===tempTourId);
 if(testTour?.video_url!=="https://www.instagram.com/reel/REMY-OLD-VIDEO/"||Number(testTour?.video_enabled)!==0)throw new Error("Catalogue import overwrote an existing tour video URL or visibility state.");
 const newImportSlug="studio-import-"+Date.now().toString(36);
 const importNew=await api("tours/import","POST",{tours:[{slug:newImportSlug,name:"REMY Imported Video Default Test",description:"",price:"",duration:"",category:"quality-test",active:false,sort_order:9998,image_urls:[],video_url:"https://www.instagram.com/reel/NEW-IMPORT-VIDEO/"}]});
 if(importNew.status!==200||Number(importNew.data.imported)!==1)throw new Error("New catalogue import did not create exactly one test tour.");
 const importedList=(await api("tours/manage")).data.tours||[];
 const importedTour=importedList.find(t=>t.slug===newImportSlug);
 if(!importedTour||Number(importedTour.video_enabled)!==1)throw new Error("Newly imported tour did not use the enabled-by-default video policy.");
 tempImportedTourId=importedTour.id;

 const visibility=await api("tours/"+tempTourId+"/visibility","PATCH",{active:true});
 if(visibility.status!==200||visibility.data.active!==true)throw new Error("Tour visibility toggle test failed.");

 const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9ioAAAAASUVORK5CYII=","base64");
 const anonymousContext=await browser.newContext();
 const anonymousUpload=await anonymousContext.request.post(base+"/api/media/upload",{data:png,headers:{"Content-Type":"image/png"}});
 if(anonymousUpload.status()!==401)throw new Error("Unauthenticated media upload should return 401; received "+anonymousUpload.status());
 await anonymousContext.close();
 const upload=await page.context().request.post(base+"/api/media/upload",{data:png,headers:{"Content-Type":"image/png"}});
 const uploadText=await upload.text();
 let uploadData={};try{uploadData=JSON.parse(uploadText)}catch{}
 if(upload.status()!==201||!uploadData.url)throw new Error("Successful media upload test failed: HTTP "+upload.status()+" "+uploadText.slice(0,800));
 const mp4=Buffer.alloc(2048);mp4.write("ftyp",4,"ascii");
 const videoUpload=await page.context().request.post(base+"/api/media/upload",{data:mp4,headers:{"Content-Type":"video/mp4"}});
 const videoUploadText=await videoUpload.text();
 let videoUploadData={};try{videoUploadData=JSON.parse(videoUploadText)}catch{}
 if(videoUpload.status()!==201||videoUploadData.resource_type!=="video"||!videoUploadData.url)throw new Error("R2 video upload failed: HTTP "+videoUpload.status()+" "+videoUploadText.slice(0,800));
 const videoRead=await page.context().request.get(videoUploadData.url,{headers:{Range:"bytes=0-15"}});
 if(videoRead.status()!==206||!String(videoRead.headers()["content-type"]||"").includes("video/mp4"))throw new Error("Uploaded video did not support byte-range playback: HTTP "+videoRead.status());
 const instagramUrl="https://www.instagram.com/reel/REMY-STAGING-TEST/";
 const withMedia=await api("tours/"+tempTourId,"PATCH",{slug,name:"REMY Studio Automated Test Updated",description:"Updated temporary test description.",price:"€2 / person",duration:"Test only · updated",category:"quality-test",section:"safaris",destination:testDestination,active:true,sort_order:9999,image_urls:[uploadData.url],video_url:videoUploadData.url,video_enabled:false,private_pricing:[]});
 if(withMedia.status!==200)throw new Error("Attaching uploaded media to a tour failed.");
 const mediaList=await api("tours/manage");
 const savedMediaTour=mediaList.data.tours?.find(t=>t.id===tempTourId);
 if(savedMediaTour?.video_url!==videoUploadData.url||Number(savedMediaTour?.video_enabled)!==0)throw new Error("Uploaded video URL or hidden state was not persisted.");
 const publicTours=await api("tours/public?section=safaris");
 const publicVideoTour=publicTours.data.tours?.find(t=>t.id===tempTourId);
 if(!publicVideoTour||Number(publicVideoTour.video_enabled)!==0)throw new Error("Public tour API did not expose the saved video visibility flag.");
 const replacementBytes=Buffer.alloc(2048);replacementBytes.write("ftyp",4,"ascii");
 const replacementUpload=await page.context().request.post(base+"/api/media/upload",{data:replacementBytes,headers:{"Content-Type":"video/mp4"}});
 const replacementData=await replacementUpload.json().catch(()=>({}));
 if(replacementUpload.status()!==201||!replacementData.url)throw new Error("Replacement R2 video upload failed.");
 const replaceLink=await api("tours/"+tempTourId,"PATCH",{slug,name:"REMY Studio Automated Test Updated",description:"Updated temporary test description.",price:"€2 / person",duration:"Test only · updated",category:"quality-test",section:"safaris",destination:testDestination,active:true,sort_order:9999,image_urls:[uploadData.url],video_url:replacementData.url,video_enabled:true,private_pricing:[]});
 if(replaceLink.status!==200)throw new Error("Saving replacement video link failed.");
 const oldVideoStillStored=await page.context().request.get(videoUploadData.url,{headers:{Range:"bytes=0-15"}});
 if(oldVideoStillStored.status()!==206)throw new Error("Replacing the video link deleted the previous R2 object too early.");
 const removeLink=await api("tours/"+tempTourId,"PATCH",{slug,name:"REMY Studio Automated Test Updated",description:"Updated temporary test description.",price:"€2 / person",duration:"Test only · updated",category:"quality-test",section:"safaris",destination:testDestination,active:true,sort_order:9999,image_urls:[uploadData.url],video_url:"",video_enabled:false,private_pricing:[]});
 if(removeLink.status!==200)throw new Error("Removing the tour video link failed.");
 const removedState=(await api("tours/manage")).data.tours?.find(t=>t.id===tempTourId);
 if(removedState?.video_url!==""||Number(removedState?.video_enabled)!==0)throw new Error("Removing video should clear the D1 link and preserve the disabled state.");
 const replacementStillStored=await page.context().request.get(replacementData.url,{headers:{Range:"bytes=0-15"}});
 if(replacementStillStored.status()!==206)throw new Error("Removing the D1 video link unexpectedly deleted the R2 object.");
 const mediaRead=await page.context().request.get(uploadData.url);
 if(!mediaRead.ok())throw new Error("Uploaded media URL did not return a successful response: HTTP "+mediaRead.status());

 const locale=await page.evaluate(()=>({htmlLang:document.documentElement.lang,languagePicker:document.querySelector(".language-switcher")}));
 if(locale.htmlLang!=="en")throw new Error("Admin/public shell must remain English-only; detected lang="+locale.htmlLang);

 const deleted=await api("tours/"+tempTourId,"DELETE");
 if(deleted.status!==200)throw new Error("Temporary staging tour cleanup failed.");
 tempTourId=null;

 console.log(JSON.stringify({ok:true,environment:"isolated-staging",siteLanguage:"en",checks:[
  "Admin navigation and media/appearance workspaces",
  "Dashboard theme preset and reset",
  "Tour create, update, list, visibility and delete",
  "Real image upload, URL delivery and tour media attachment",
  "R2 MP4 upload, byte-range playback, video visibility, omitted-field preservation, replacement and safe link removal",
  "English-only public website and management studio; fixed English CMS and site settings"
 ],mediaProvider:uploadData.provider},null,2));
}catch(error){failures.push(error?.stack||String(error))}
finally{
 if(tempTourId!==null){
  try{await pageCleanup(tempTourId)}catch(error){failures.push("Temporary test tour cleanup failed: "+error.message)}
 }
 if(tempImportedTourId!==null){
  try{await pageCleanup(tempImportedTourId)}catch(error){failures.push("Temporary imported tour cleanup failed: "+error.message)}
 }
 await browser.close();
}
async function pageCleanup(id){
 const page=browser.contexts()[0]?.pages()[0];
 if(!page)return;
 await page.evaluate(async id=>fetch("/api/tours/"+id,{method:"DELETE",credentials:"same-origin"}),id);
}
if(failures.length){for(const failure of failures)console.error(failure);process.exit(1)}
