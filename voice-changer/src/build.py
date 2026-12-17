import base64
s=open('src.html').read(); e=open('engine.js').read().replace("if (typeof module !== 'undefined') module.exports = { VoiceEngine, VOICES, measure };\n","")
s=s.replace('/*ENGINE*/',e).replace('/*SAMPLE*/',base64.b64encode(open('sample.mp3','rb').read()).decode())
s=s.replace('/*ICON*/',base64.b64encode(open('icon.png','rb').read()).decode())
open('../index.html','w').write(s); print(len(s))
