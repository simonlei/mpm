# mpm-vue3 有、web 没有的功能

对比范围是两个前端：`mpm-vue3` 和 `web`。后端以 `mpm-go` 为准。`mpm-vue3` 删除后，仍可按下面的片段把这些交互补回 `web`。路径是删除前的源码位置。

两边都已经有的能力不再展开：登录、个人中心改自己的姓名和密码、管理员创建列表编辑删除用户、按时间浏览、按相册浏览、地图、人脸列表（改名、收藏、隐藏、按名字过滤、合并到已命名的人）、活动的新建编辑删除、标签筛选和编辑、只看收藏、只看视频、按 id / 拍摄时间 / 大小 / 宽高排序、单张照片改描述和拍摄时间、旋转、下载原图、播放视频、详情里画人脸框并改人名（重名时提示）、把当前照片设为代表脸、对当前照片重扫、删掉一个框、批量收藏、批量加入已有活动、批量删除、对选中照片批量改时间、描述、经纬度、Ctrl / Shift 点选、回收站按时间线浏览和清空、按文件上传图片和视频。

老前端请求体多用驼峰（`fromPath`、`faceId`、`toDate`）。Go 收的是蛇形（`from_path`、`face_id`、`to_date`）。下面片段保持 Vue 原文，接到新前端时改用 `web` 里已有的 API 字段名。

## 总览

| 能力 | 老前端入口 | 新前端现状 |
| --- | --- | --- |
| 选整个目录上传，最多 10 个并发 | 顶栏上传按钮，`webkitdirectory` | 逐个文件或拖文件，最多 100 个，传完一个再传下一个 |

## 1. 整目录上传

顶栏按钮打开一个隐藏的 `<input type="file" webkitdirectory>`。只收 `image/*` 和 `video/*`。同一轮共用一个 `batchId`（`Date.now()`），队列并发 10。每个文件还带上 `lastModified`。全部完成后把筛选 store 重置，用来刷新列表。

来源：`mpm-vue3/src/layouts/components/UploadPhotoButton.vue`、`mpm-vue3/src/api/photos.ts`。

```vue
<input id="uploadx" directory hidden="true" type="file" webkitdirectory
       @change="uploadFiles"/>
```

```ts
let q = async.queue(async function (task, callback) {
  await uploadPhoto(task.batchId, task.file);
  count++;
  callback();
}, 10);

const uploadFiles = async () => {
  count = 0;
  progressVisible.value = true;
  total = uploadx.files.length;
  const batchId = Date.now();

  for (let i = 0; i < uploadx.files.length; i++) {
    let file = uploadx.files[i];
    if (file.type.startsWith("image") || file.type.startsWith("video")) {
      q.push({batchId: batchId, file: file}, function (err) {
        updatingProgress();
      });
    } else {
      total--;
    }
  }
};

export function uploadPhoto(batchId: number, photo: File) {
  let formData = new FormData();
  formData.append("file", photo);
  formData.append("lastModified", '' + photo.lastModified);
  formData.append("batchId", '' + batchId);
  return request.post<number>({
    headers: { "Content-Type": "multipart/form-data" },
    url: '/uploadPhoto',
    data: formData,
  });
}
```

`FormData` 没有把 `webkitRelativePath` 当作文件名传上去，目录层级不会进上传路径。Go 的 `uploadPhoto` 只读 `file` 和 `lastModified`，不读 `batchId`。要补的是选目录和并发；`batchId` 现在没有消费方。

新前端 `Upload.vue` 用 `t-upload` 多选，`accept="image/*,video/*"`，上限 100，`for` 循环里 `await uploadFile`，一个完成才传下一个。`lastModified` 已经在传。

## 不计入

这些在老前端里能看见，但不是还要补的功能：

- `src/layouts/components/Search.vue` 只切换输入框焦点，不发起搜索。
- `src/api/list.ts`、`src/api/detail.ts` 是模板接口（`/get-list`、`/get-card-list`、`/get-purchase-list`、`/get-project-list`），业务页没有用。
- 顶栏设置按钮和「跳转到文件夹」菜单项是注释。
- 顶栏 GitHub 链接指向 `https://github.com/simonlei/mpm`。
- `loadMarkers()` 已写好，`PhotoMap.vue` 里的调用被注释。地图实际数据走 GeoJSON，新前端已经在用。
