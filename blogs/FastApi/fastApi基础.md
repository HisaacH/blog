---
title: FastApi基础
date: 2022-03-16
sidebar: 'auto'
tags:
 - FastApi
categories:
 -  Web框架
---

## FastApi基础

### 初始化一个fastapi项目
使用uvicorn启动项目

```python
import uvicorn
from typing import Union
from fastapi import FastAPI

# 创建一个app
app = FastAPI()


@app.get("/")
def read_root():
    return {"Hello": "World"}

if __name__ == '__main__':
    uvicorn.run('main:app',host='localhost',port=5000)

```

### Api文档
>由 Swagger UI 提供的 API 文档：http://127.0.0.1:8000/docs。

>由 ReDoc 提供的 API 文档：         http://127.0.0.1:8000/redoc。

## 路径参数
```python
@app.get("/")
def read_root():
    return {"Hello": "World"}

# 路径参数 item_id
@app.get("/items/{item_id}")
def read_item(item_id: int):
    return {"item_id": item_id}

# 查询参数
#item_id 是路径参数而 q 不是，因此 q 是一个查询参数。
@app.get("/items/{item_id}")
def read_item(item_id: int, query: Union[str, None] = None):
    return {"item_id": item_id, "query": query}

```
### 顺序很重要
在创建路径操作时，你会发现有些情况下路径是固定的。

比如 /users/me，我们假设它用来获取关于当前用户的数据.

然后，你还可以使用路径 /users/{user_id} 来通过用户 ID 获取关于特定用户的数据。

由于路径操作是按顺序依次运行的，你需要确保路径 /users/me 声明在路径 /users/{user_id}之前。
```python
@app.get("/users/me")
async def read_user_me():
    return {"user_id": "the current user"}


@app.get("/users/{user_id}")
async def read_user(user_id: str):
    return {"user_id": user_id}
```

### 路径转换器（路径任意匹配）
```python
@app.put("/file/{file_path_str:path}")
async def file_path(file_path_str: str):
    return {"item_id": file_path_str}
```
>request:
curl -X 'PUT' 'http://localhost:8000/file/222' -H 'accept: application/json'

>response_body:
{
  "item_id": "222"
}
## 设置请求体
``` python
class Item(BaseModel):
    name: str
    description: Union[str, None] = None
    price: float
    tax: Union[float, None] = None


app = FastAPI()


@app.post("/items/")
async def create_item(item: Item):
    return item
```

### 请求体+路由参数+查询参数

函数参数将依次按如下规则进行识别：

如果在路径中也声明了该参数，它将被用作路径参数。
如果参数属于单一类型（比如 int、float、str、bool 等）它将被解释为查询参数。
如果参数的类型被声明为一个 Pydantic 模型，它将被解释为请求体。
```python
@app.put("/items/{item_id}")
async def create_item(item_id: int, item: Item, q: Union[str, None] = None):
    result = {"item_id": item_id, **item.dict()}
    if q:
        result.update({"q": q})
    return result
```
