import { Lightbulb, ListTree, Workflow } from 'lucide-react'
export const templates = [
  {
    name: '灵感发散',
    description: '从一个问题开始，收集不同的可能。',
    icon: Lightbulb,
    branches: [
      { title: '观察到的现象', children: ['记录一个瞬间'] },
      { title: '可能的解释', children: ['换个角度'] },
      { title: '下一步尝试', children: ['最小实验'] },
    ],
  },
  {
    name: '阅读笔记',
    description: '整理原文、观点和自己的问题。',
    icon: ListTree,
    branches: [
      { title: '作者的观点', children: ['核心论点'] },
      { title: '原文摘录', children: ['值得保留的一句话'] },
      { title: '我的思考', children: ['还有什么疑问？'] },
    ],
  },
  {
    name: '项目规划',
    description: '梳理目标、里程碑和手头的行动。',
    icon: Workflow,
    branches: [
      { title: '项目目标', children: ['成功的标准'] },
      { title: '里程碑', children: ['第一阶段'] },
      { title: '行动清单', children: ['本周要做的事'] },
    ],
  },
]
