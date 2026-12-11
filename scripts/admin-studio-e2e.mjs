import { chromium } from "playwright";

const base=String(process.env.REMY_STAGING_URL||"").replace(/\/$/,"");
const password=String(process.env.REMY_STAGING_ADMIN_PASSWORD||"");
if(!base||!password)throw new Error("REMY_STAGING_URL and REMY_STAGING_ADMIN_PASSWORD are required.");

const browser=await chromium.launch({headless:true});
const failures=[];
let tempTourId=null;
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.on("pageerror",e=>failures.push("Browser error: "+e.message));
 const healthResponse=await page.request.get(base+"/api/health");
 if(!healthResponse.ok())throw new Error("Staging health endpoint failed.");
 const health=await healthResponse.json();
 if(health.databaseReachable!==true)throw new Error("Staging D1 is not reachable.");
 if(health.workersAiConfigured!==true)throw new Error("Workers AI is not configured in staging; AI inference test cannot run.");

 await page.goto(base+"/admin.html",{waitUntil:"domcontentloaded"});
 await page.locator("#password").fill(password);
 await page.locator('#loginForm button[type="submit"]').click();
 await page.waitForFunction(()=>!document.getElementById("dashboard")?.classList.contains("hidden"),null,{timeout:15000});

 for(const key of ["overview","tours","bookings","services","pages","settings","media","ai","appearance"]){
  if(!(await page.locator('[data-page="'+key+'"]').count()))throw new Error("Admin navigation is missing "+key+".");
 }
 await page.locator('[data-page="media"]').click();
 await page.locator("#mediaGrid").waitFor({state:"visible"});
 await page.locator('[data-page="ai"]').click();
 await page.waitForFunction(()=>document.getElementById("aiBindingStatus")?.textContent==="Connected",null,{timeout:10000}).catch(()=>{});
 if((await page.locator("#aiBindingStatus").innerText())!=="Connected")throw new Error("AI Studio does not show the connected Workers AI binding.");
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

 const slug="studio-e2e-"+Date.now().toString(36);
 const created=await api("tours","POST",{slug,name:"REMY Studio Automated Test",description:"Temporary isolated staging test experience for admin CRUD and AI validation.",price:"€1 / person",duration:"Test only",category:"quality-test",active:false,sort_order:9999,image_urls:[],video_url:"",private_pricing:[]});
 if(created.status!==201||!created.data.id)throw new Error("Tour create test failed: HTTP "+created.status+" "+JSON.stringify(created.data));
 tempTourId=created.data.id;

 const updated=await api("tours/"+tempTourId,"PATCH",{slug,name:"REMY Studio Automated Test Updated",description:"Updated temporary test description.",price:"€2 / person",duration:"Test only · updated",category:"quality-test",active:false,sort_order:9999,image_urls:[],video_url:"",private_pricing:[]});
 if(updated.status!==200)throw new Error("Tour update test failed: HTTP "+updated.status);
 const listed=await api("tours/manage");
 const testTour=listed.data.tours?.find(t=>t.id===tempTourId);
 if(!testTour||testTour.name!=="REMY Studio Automated Test Updated")throw new Error("Updated tour was not returned by management list.");

 const visibility=await api("tours/"+tempTourId+"/visibility","PATCH",{active:true});
 if(visibility.status!==200||visibility.data.active!==true)throw new Error("Tour visibility toggle test failed.");

 const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9ioAAAAASUVORK5CYII=","base64");
 const upload=await page.context().request.post(base+"/api/media/upload",{multipart:{file:{name:"remy-studio-smoke.png",mimeType:"image/png",buffer:png}}});
 const uploadData=await upload.json().catch(()=>({}));
 if(upload.status()!==201||!uploadData.url)throw new Error("Successful media upload test failed: HTTP "+upload.status()+" "+JSON.stringify(uploadData));
 const videoUpload=await page.context().request.post(base+"/api/media/upload",{multipart:{file:{name:"remy-video-smoke.mp4",mimeType:"video/mp4",buffer:Buffer.from("REMY VIDEO UPLOAD MUST BE REJECTED")}}});
 const videoUploadData=await videoUpload.json().catch(()=>({}));
 if(videoUpload.status()!==415||!String(videoUploadData.error||"").includes("Only photo uploads are supported"))throw new Error("Video upload was not rejected as required: HTTP "+videoUpload.status()+" "+JSON.stringify(videoUploadData));
 const instagramUrl="https://www.instagram.com/reel/REMY-STAGING-TEST/";
 const withMedia=await api("tours/"+tempTourId,"PATCH",{slug,name:"REMY Studio Automated Test Updated",description:"Updated temporary test description.",price:"€2 / person",duration:"Test only · updated",category:"quality-test",active:true,sort_order:9999,image_urls:[uploadData.url],video_url:instagramUrl,private_pricing:[]});
 if(withMedia.status!==200)throw new Error("Attaching uploaded media to a tour failed.");
 const mediaList=await api("tours/manage");
 const savedMediaTour=mediaList.data.tours?.find(t=>t.id===tempTourId);
 if(savedMediaTour?.video_url!==instagramUrl)throw new Error("Instagram video link was not saved and returned exactly.");
 const mediaRead=await page.context().request.get(uploadData.url);
 if(!mediaRead.ok())throw new Error("Uploaded media URL did not return a successful response: HTTP "+mediaRead.status());

 const aiSource={
  slug,
  name:"REMY Studio Automated Test Updated",
  description:"A temporary staging-only day trip from Dahab. Includes hotel transfers, lunch, mask and life jacket. Departure 08:30; return 17:00.",
  price:"€2 / person",
  duration:"08:30–17:00",
  category:"quality-test",
  dry_run:true
 };
 const localeResults=[];
 for(const language of ["ar","ru","pl","fr","es","de"]){
  console.log("Starting isolated Workers AI dry-run for locale: "+language);
  try{
   const result=await api("translations/tour","POST",{...aiSource,target_languages:[language]});
   const valid=result.status===200&&result.data.translation?.status==="dry_run"&&
    Array.isArray(result.data.translation.languages)&&result.data.translation.languages.length===1&&
    result.data.translation.languages[0]===language;
   localeResults.push({language,passed:valid,httpStatus:result.status,
    error:valid?null:(result.data.error||result.data.message||"Unexpected dry-run response")});
   console.log("Finished Workers AI dry-run for "+language+": "+(valid?"PASS":"FAIL")+" (HTTP "+result.status+").");
  }catch(error){
   console.error("Workers AI dry-run timed out or failed for "+language+": "+String(error?.message||error));
   localeResults.push({language,passed:false,error:String(error?.message||error)});
  }
 }

 const deleted=await api("tours/"+tempTourId,"DELETE");
 if(deleted.status!==200)throw new Error("Temporary staging tour cleanup failed.");
 tempTourId=null;

 const failedLocales=localeResults.filter(result=>!result.passed);
 if(localeResults.length!==6||failedLocales.length){
  throw new Error("Workers AI locale validation did not pass for all six supported languages: "+JSON.stringify(failedLocales));
 }

 console.log(JSON.stringify({ok:true,environment:"isolated-staging",checks:[
  "Admin navigation and media/AI/appearance workspaces",
  "Dashboard theme preset and reset",
  "Tour create, update, list, visibility and delete",
  "Real image upload, URL delivery and tour media attachment",
  "Workers AI translation inference tested independently for each supported non-English locale in non-persistent dry-run mode"
 ],aiLocaleResults:localeResults,aiLocalesPassed:localeResults.filter(x=>x.passed).map(x=>x.language),
 aiLocalesFailed:localeResults.filter(x=>!x.passed).map(x=>x.language),mediaProvider:uploadData.provider},null,2));
}catch(error){failures.push(error?.stack||String(error))}
finally{
 if(tempTourId!==null){
  try{await pageCleanup(tempTourId)}catch(error){failures.push("Temporary test tour cleanup failed: "+error.message)}
 }
 await browser.close();
}
async function pageCleanup(id){
 const page=browser.contexts()[0]?.pages()[0];
 if(!page)return;
 await page.evaluate(async id=>fetch("/api/tours/"+id,{method:"DELETE",credentials:"same-origin"}),id);
}
if(failures.length){for(const failure of failures)console.error(failure);process.exit(1)}
