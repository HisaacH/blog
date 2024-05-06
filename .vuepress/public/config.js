module.exports = {
  "title": "洪某某的博客",
  "description": "腰里別着喇叭的喇嘛",
  "dest": "public",
 "base": "/blog/",
  plugins:[
      // [
      //   //先安装在配置， npm install vuepress-plugin-meting --save
      //   'meting',
      // {
      //    // 这个 API 是不可用的，只是作为示例而已
      //    metingApi: 'https://meting.example.com/api/',
      //    meting: {
      //       server: 'netease',
      //       type: 'playlist',
      //       mid: '6838211960',
      //    }, // 不配置该项的话不会出现全局播放器
      //    aplayer: {
      //       lrcType: 3,
      //    },
      //    defaultCover: 'https://nyakku.moe/avatar.jpg',
      // }],
      
      [
        //动态标题 先安装在配置， npm install vuepress-plugin-dynamic-title --save
        "dynamic-title",
        {
          showIcon: "/favicon.ico",
          showText: "又好了！",
          hideIcon: "/failure.ico",
          hideText: "喔哟，崩溃啦！",
          recoverTime: 2000
        }
      ],
      [
        //图片放大插件 先安装在配置， npm install vuepress-plugin-dynamic-title --save
        '@vuepress/plugin-medium-zoom', {
          selector: '.page img',
          delay: 1000,
          options: {
            margin: 24,
            background: 'rgba(25,18,25,0.9)',
            scrollOffset: 40
          }
        }
      ],
      
  
      ["vuepress-reco/vuepress-plugin-loading-page"],
["@vuepress-reco/plugin-code-copy"],


      ["vuepress-plugin-auto-sidebar",{}],
      
      // ["vuepress-plugin-nuggets-style-copy"],
      // ["@vuepress-yard/vuepress-plugin-window", {
      //   title: "水手服的小姑凉",  //vuepress公告插件 先安装在配置 npm install @vuepress-yard/vuepress-plugin-window --save
      //   contentInfo: {
      //     title: "水手服的小姑凉",
      //     needImg: true,
      //     imgUrl: "https://s3.ax1x.com/2020/12/13/reREkR.jpg",
      //     content: "随便看",
      //     contentStyle: ""
      //   },
      //   bottomInfo: {
      //     btnText: '关于',
      //     linkTo: ''
      //   },
      //   closeOnce: true,
      //   delayMount: 1000
      // }],
      [
        //先安装在配置， npm install @vuepress-reco/vuepress-plugin-kan-ban-niang --save
        "@vuepress-reco/vuepress-plugin-kan-ban-niang",
        {
          theme: [ 'blackCat','koharu', 'whiteCat', 'haru1', 'haru2', 'haruto', 'izumi', 'shizuku', 'wanko', 'miku', 'z16'],
          clean: false,
          messages: {
            welcome: '欢迎',
            home: '主页',
            theme: 'whiteCat',
            close: '再见'
          },
          width: 240,
          height: 352
        }]
  ],
  "head": [
    [
      "link",
      {
        "rel": "icon",
        "href": "/favicon.ico"
      }
    ],
    [
      "meta",
      {
        "name": "viewport",
        "content": "width=device-width,initial-scale=1,user-scalable=no"
      }
    ]
  ],
  "theme": "reco",
  "themeConfig": {
    "nav": [
      {
        "text": "Home",
        "link": "/",
        "icon": "reco-home"
      },
      {
        "text": "TimeLine",
        "link": "/timeline/",
        "icon": "reco-date"
      },
      {
        "text": "Docs",
        "icon": "reco-message",
        "items": [
          {
            "text": "vuepress-reco",
            "link": "/docs/theme-reco/"
          }
        ]
      },
      {
        "text": "Contact",
        "icon": "reco-message",
        "items": [
          {
            "text": "GitHub",
            "link": "https://github.com/recoluan",
            "icon": "reco-github"
          }
        ]
      }
    ],
    "subSidebar": {
      "auto"
    },
    "type": "blog",
    "blogConfig": {
      "category": {
        "location": 2,
        "text": "Category"
      },
      "tag": {
        "location": 3,
        "text": "Tag"
      }
    },
    "friendLink": [
      {
        "title": "vuepress-theme-reco",
        "desc": "A simple and beautiful vuepress Blog & Doc theme.",
        "avatar": "https://vuepress-theme-reco.recoluan.com/icon_vuepress_reco.png",
        "link": "https://vuepress-theme-reco.recoluan.com"
      }
    ],
    "logo": "/logo.jpg",
    "search": true,
    "searchMaxSuggestions": 10,
    "lastUpdated": "Last Updated",
    "author": "isaac",
    "authorAvatar": "/avatar.jpg",
    "record": "xxxx",
    "startYear": "2017",
    "pluginAutoNav": {
      /**
       * Generate links for the sidebar (nests children)
       */
      "createSidebar": true,
      /**
       * Generate links for the top navbar
       */
      "createNav": true,
      /**
       * If true it should show the whole tree else show by section (landing page)
       */
      "sidebarAllSections": false
    }

  },
  "markdown": {
    "lineNumbers": true
  }
}
