# Pixel Office 3D

一个实验性、拿来玩的 [Gerdr](https://github.com/gerdr-dev/gerdr) 插件：把 [Superagent](https://github.com/gerdr-dev/gerdr-panel-superagent) 任务面板画成一栋三层的像素小楼，在你自己的浏览器里看。

<p align="center"><img src="pixel-office/screenshot.jpg" alt="三层的像素办公楼：三楼秘书和老板，二楼一排排工位，一楼休息区和健身房，楼前马路上有公交车" width="100%" /></p>

一个任务就是一个员工：在干活的敲代码，在等别人的玩点别的，等你拍板的头顶冒“?”，停下的去健身房、沙发上待着。
外面来的消息由快递员送到邮筒，秘书下楼拿信，送到对应的员工手边；新任务的员工坐出租车来，做完的打车走。

*An experimental, just-for-fun Gerdr add-on: your Superagent board as a 3D pixel office, opened in your own browser.*

## 安装

这个仓库自己就是一个插件商店（只有这一个插件）。在 Gerdr 的 设置 → 扩展 → 商店 里添加 `gerdr-dev/gerdr-addon-pixel-office-3d`，再装「像素办公室 3D」；或者：

```bash
gerdr addon store add gerdr-dev/gerdr-addon-pixel-office-3d
gerdr addon install pixel-office
```

装好后点侧边栏的小楼按钮，用默认浏览器打开 `http://127.0.0.1:7880/`。要装着 Node；同一台电脑的 Gerdr 项目里要装着 Superagent 面板。

说明、操作、数据怎么读见 [pixel-office/README.md](pixel-office/README.md)。

`pixel-office/www/pixel-office.min.js` 是打包、压缩后的办公室（连同 three.js，MIT）；源码和渲染引擎不公开。
