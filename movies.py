import os,json,subprocess
for tag,title in [('pc-before','before'),('checked','after')]:
 ts=json.load(open(tag+'/times.json'))
 with open(tag+'/frames.txt','w') as f:
  for i,t in enumerate(ts):
   f.write('file frames/%d.jpg\nduration %.6f\n'%(i,ts[i+1]-t if i<len(ts)-1 else .05))
 subprocess.run(['ffmpeg','-loglevel','error','-y','-f','concat','-i',tag+'/frames.txt','-vf','fps=30,format=yuv420p','-an','-vcodec','libx264','-preset','veryfast','-threads','3','-crf','19','-movflags','+faststart','pack/'+title+'.mp4'],check=True)
