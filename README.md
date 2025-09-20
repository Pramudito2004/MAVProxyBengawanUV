# MAVProxy + Simple Web Interface

Proyek ini menghubungkan MAVProxy sebagai ground control station (GCS) dengan website sederhana berbasis HTML, CSS, dan JavaScript. Website dapat digunakan sebagai antarmuka dasar untuk visualisasi atau interaksi MAVLink.


## Prasyarat

- Python 3.7+  
- pip  
- Sistem Operasi: Linux, Windows, atau MacOS  
- Visual Studio Code (opsional tapi dianjurkan)  

---

## Setup MAVProxy

### Install Module tambahan
```
pip install --upgrade pip setuptools wheel
pip install mavproxy wxPython pyttsx3 openai gtts playsound websockets
```
Kalau kurang jelas bisa tanya ke atmin nopal wkwkwkwk

### Git Clone 
```
git clone https://github.com/Pramudito2004/MAVProxyBengawanUV.git
```

### Update MAVProxy
```
python3 -m pip install mavproxy pymavlink --upgrade --user
```

### Menjalankan MAVProxy
```
python -m mavproxy
```

### Upload WP
```
wp load "namawp.waypoints"
```
Nama wp diganti path file wp

### Menjalankan MAVProxy dengan master COM (jika yang sebelumnya tidak bisa)
```
python -m mavproxy --master=<COM berapa>
```

### Command untuk Load Module
```
module load <module>
```
example
```
module load chat
```

## Setup Website

### Buka Folder Website
```
cd MAVProxyBengawanUV/modules/0WEB
```

### Jalankan index.html dengan Extension Live Server
1. Install [Live Server](https://marketplace.visualstudio.com/items?itemName=ritwickdey.LiveServer)
2. Buka index.html
3. Gunakan shortcut Ctrl + Shift + P
4. Pilih `Live Server: Open with Live Server`


### Rekomendasi Extension VS Code
- [Prettier - Code Formatter](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode): Otomatis format HTML, CSS, dan JS  
- [HTML CSS Support](https://marketplace.visualstudio.com/items?itemName=ecmel.vscode-html-css): IntelliSense untuk HTML dan CSS  
- [JavaScript (ES6) code snippets](https://marketplace.visualstudio.com/items?itemName=xabikos.JavaScriptSnippets): Snippet kode modern JS  
- [Emmet](https://code.visualstudio.com/docs/editor/emmet): Shortcut HTML & CSS (bawaan VS Code, dokumentasi resmi)  
- [CSS Peek](https://marketplace.visualstudio.com/items?itemName=pranaygp.vscode-css-peek): Navigasi dari HTML ke CSS  
