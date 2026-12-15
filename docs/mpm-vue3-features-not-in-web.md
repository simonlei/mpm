# mpm-vue3 有、web 没有的功能

对比范围是两个前端：`mpm-vue3` 和 `web`。后端以 `mpm-go` 为准。`mpm-vue3` 删除后，仍可按下面的片段把这些交互补回 `web`。路径是删除前的源码位置。

两边都已经有的能力不再展开：登录、个人中心改自己的姓名和密码、管理员创建列表编辑删除用户、按时间浏览、按相册浏览、地图、人脸列表（改名、收藏、隐藏、按名字过滤）、活动的新建编辑删除、标签筛选和编辑、只看收藏、只看视频、按 id / 拍摄时间 / 大小 / 宽高排序、单张照片改描述和拍摄时间、旋转、下载原图、播放视频、详情里画人脸框并改人名、批量收藏、批量加入已有活动、批量删除、对选中照片批量改时间、描述、经纬度、Ctrl / Shift 点选、回收站按时间线浏览和清空、按文件上传图片和视频。

`web/src/api/index.ts` 里已经封装、页面还没调用的接口：`mergeFaceApi`、`removePhotoFaceInfoApi`、`rescanFaceApi`，以及 `updateFaceApi` 的 `selected_face`。

老前端请求体多用驼峰（`fromPath`、`faceId`、`toDate`）。Go 收的是蛇形（`from_path`、`face_id`、`to_date`）。下面片段保持 Vue 原文，接到新前端时改用 `web` 里已有的 API 字段名。

## 总览

| 能力 | 老前端入口 | 新前端现状 |
| --- | --- | --- |
| 合并人脸、把当前照片设为代表脸、对当前照片重扫、删掉某个人脸框 | 人脸侧栏、详情按钮、人脸框关闭 | 四个接口已封装，页面未调用 |
| 网格方向键、Shift 扩选、Enter 打开、`c` 复制缩略图、`d` 删除、`r` 旋转、跳到第 N 张 | `KeyBoardListener.vue`、顶栏数字框 | 只有大图查看器里的左右键和 Esc |
| 筛选条件刷新后还在 | `photoFilter` store，`persist: true` | 收藏、视频、排序、目录写在页面本地状态里；回收站开关在 store 里，刷新后都不保留 |
| 选整个目录上传，最多 10 个并发 | 顶栏上传按钮，`webkitdirectory` | 逐个文件或拖文件，最多 100 个，传完一个再传下一个 |

## 1. 人脸：合并、代表脸、重扫、删掉一个框

改名、收藏、隐藏、按名字过滤、显示隐藏人脸，新前端 `Faces.vue` 已经有。下面四项没有。

### 合并到另一个已命名的人

来源：`mpm-vue3/src/pages/dashboard/photos/components/FacePanel.vue`。

```ts
async function showMergeFaceDlg(face: FaceInfo) {
  currentFace.value = face.faceId;
  names.value = await getFacesWithName();
  showNameSelectDlg.value = true;
}

function confirmDlg() {
  showNameSelectDlg.value = false;
  mergeFace(currentFace.value, selectedFaceId.value).then(() => {
    MessagePlugin.success(`已合并人脸数据`);
    filterStore.change({dateKey: null, path: null, faceId: selectedFaceId.value});
    faceStore.changeSelectedFace();
  });
}

export function mergeFace(from: number, to: number) {
  return request.post({url: '/mergeFace', data: {from: from, to: to}});
}
```

对话框是一个可搜索的 `t-select`，选项来自 `/getFacesWithName`，标签是人名，值是 `faceId`。Go 的 JSON 字段同样是 `from`、`to`，`mergeFaceApi` 可以直接用。

### 把当前照片设为代表脸

只在正在按某个人脸筛选时出现（`filterStore.faceId != null`）。按钮文案是「设置当前为默认人脸」。

来源：`mpm-vue3/src/pages/dashboard/photos/components/PhotoDescribeTable.vue`。

```ts
async function setDefaultFace() {
  const result = await updateFace({ faceId: filterStore.faceId, selectedFace: photo.id });
  const faceStore = faceModule();
  await faceStore.changeSelectedFace();
  MessagePlugin.success('设置人脸成功');
}
```

这里的 `selectedFace` 传的是照片 id。Go 的 `updateFace` 用 `selected_face` 当 `photo_id`，再去 `photo_face_info` 里找 `photo_id + face_id` 对应的行，把该行 id 存成代表脸。`updateFaceApi` 已有 `selected_face` 字段。

### 对当前照片重新识别

来源：同一文件。成功后重新拉这张照片的人脸框。

```ts
function rescanFaceInPhoto() {
  rescanFace(photo.id).then(async () => {
    faceStore.photoFaces = await getFacesForPhoto(photo.id);
    MessagePlugin.success('重新扫描人脸成功');
  });
}

export function rescanFace(id: number) {
  return request.post<number>({url: '/rescanFace', data: {id: id}});
}
```

### 删掉照片上的某个人脸框

「圈人」按钮翻转 `faceStore.circleFace`。框用 `t-tag` 叠在图上，点标签改名，点关闭则确认后从列表拿掉并调删除接口。

来源：`mpm-vue3/src/pages/dashboard/photos/components/PhotoFaceCircle.vue`。框的坐标按小图 2560×1440 和当前显示区域换算，`calcFaceStyle` 整段在这个文件里。新前端 `PhotoDetail.vue` 已经会画框和改名，缺的是关闭框时删除记录。

```ts
function handleClose(index, face) {
  const confirmDia = DialogPlugin({
    header: '删除这个人脸？',
    body: '确定删除当前人脸？',
    confirmBtn: '确认',
    cancelBtn: '取消',
    onConfirm: ({e}) => {
      faceStore.photoFaces.splice(index, 1);
      removePhotoFaceInfo(face.id);
      confirmDia.hide();
    },
    onClose: ({e, trigger}) => {
      confirmDia.hide();
    },
  });
}

export function removePhotoFaceInfo(id: number) {
  return request.post<number>({url: '/removePhotoFaceInfo', data: {id: id}});
}
```

`face.id` 是 `photo_face_info` 的行 id，不是 `face_id`。`getFacesForPhoto` 的返回里这个字段就叫 `id`。

重名时改名会失败并重新打开输入框。来源：`mpm-vue3/src/pages/dashboard/photos/components/faceFunction.ts`。新前端编辑人脸时如果后端返回 false，需要同样提示「有重名的人存在」。

```ts
export function changeFaceName(face: FaceInfo) {
  dlgStore.textInputTitle = '请输入对应的人名';
  dlgStore.textInputValue = face.name;
  dlgStore.textInputDlg = true;

  function realChangeName() {
    return (inputValue: string) => {
      updateFace({faceId: face.faceId, name: inputValue}).then((result: Boolean) => {
        if (result) {
          face.name = inputValue;
        } else {
          MessagePlugin.error("有重名的人存在，请更换名字再试");
          dlgStore.textInputDlg = true;
          dlgStore.whenInputConfirmed(realChangeName());
        }
      });
    };
  }

  dlgStore.whenInputConfirmed(realChangeName());
}
```

## 2. 网格快捷键、跳到第 N 张、筛选记忆

输入框和文本域聚焦时不响应。方向键按 `gridItems`（一行的张数）上下移动。Shift 会走范围选择。详情已经打开时，移动选中项会跟着换大图。

来源：`mpm-vue3/src/pages/dashboard/photos/components/KeyBoardListener.vue`、`mpm-vue3/src/store/modules/select-module.ts`、`mpm-vue3/src/layouts/components/Header.vue`。

```ts
onKeyStroke('c', (e) => {
  if (selectStore.lastSelectedIndex < 0 || selectStore.lastSelectedIndex > photoStore.idList.length - 1) return;
  if (notUsingInput()) {
    let index = selectStore.lastSelectedIndex;
    photoStore.getPhotoById(photoStore.idList[index].id, index).then(photo => {
      let imageSource = '/cos/small/' + photo.name;
      copyImageToClipboard(imageSource);
      MessagePlugin.success('复制图片成功');
    });
  }
});
onKeyStroke('d', async (e) => {
  if (notUsingInput()) {
    await photoStore.deleteSelectedPhotos();
    if (detailViewStore.detailVisible) {
      await detailViewStore.showDetailView(selectStore.lastSelectedIndex);
    }
  }
});
onKeyStroke('r', async (e) => {
  if (notUsingInput()) {
    await photoStore.rotateSelectedPhotos();
    if (detailViewStore.detailVisible) {
      await detailViewStore.showDetailView(selectStore.lastSelectedIndex);
    }
  }
});
onKeyStroke('Enter', async (e) => {
  if (notUsingInput())
    await detailViewStore.showDetailView(selectStore.lastSelectedIndex);
});
onKeyStroke('ArrowLeft', (e) => {
  if (notUsingInput()) selectStore.changeSelectedIndex(-1, e.shiftKey);
});
onKeyStroke('ArrowRight', (e) => {
  if (notUsingInput()) selectStore.changeSelectedIndex(1, e.shiftKey);
});
onKeyStroke('ArrowUp', (e) => {
  if (notUsingInput()) selectStore.changeSelectedIndex(-photoStore.gridItems, e.shiftKey);
});
onKeyStroke('ArrowDown', (e) => {
  if (notUsingInput()) selectStore.changeSelectedIndex(photoStore.gridItems, e.shiftKey);
});
```

`r` 对选区里每张已加载照片顺时针转 90 度，再写 `updateImage` 的 `rotate`。新前端还没有这条，详情里只能转当前这一张。

```ts
async rotateSelectedPhotos() {
  const selectStore = selectModuleStore();
  for (const number of selectStore.selectedIndexes) {
    let item = this.picsMap.get(this.idList[number].id);
    if (item != null) {
      let rotate = (item.rotate + 90) % 360;
      const result = await updatePhoto(item, {'rotate': rotate});
      Object.assign(item, result);
    }
  }
}
```

`c` 用的是 `copy-image-clipboard`，复制的是 `/cos/small/{name}`，不是原图。

`d` 删除时收集的是照片 `name`，请求体是名字数组：

```ts
async deleteSelectedPhotos() {
  const selectStore = selectModuleStore();
  let names = [];
  selectStore.selectedIndexes.forEach((number) => {
    let item = this.picsMap.get(this.idList[number].id);
    if (item != null) names.push(item.name);
  });
  await trashPhotos(names);
  // 从 idList 里按索引从大到小 splice，再把选中落在剩余范围内
}

export function trashPhotos(photoNames: String[]) {
  return request.post<number>({ url: '/trashPhotos', data: photoNames });
}
```

Go 的 `/api/trashPhotos` 收的是数字 id 数组。新前端已经按 id 调用。补快捷键时沿用新前端的 id 列表，不要把名字数组照搬过去。

点选规则：普通点击清空后只留当前；Ctrl / Meta 切换当前这一张；Shift 把上一次选中到当前之间的下标都加进集合。

```ts
selectIndex(index: number, metaKey: boolean, shiftKey: boolean) {
  if (this.lastSelectedIndex == null) this.lastSelectedIndex = -1;
  const selectedIndexes = this.selectedIndexes;
  if (shiftKey && this.lastSelectedIndex >= 0) {
    for (let i = Math.min(this.lastSelectedIndex, index); i <= Math.max(this.lastSelectedIndex, index); i++) {
      selectedIndexes.add(i);
    }
    this.lastSelectedIndex = index;
  } else if (metaKey) {
    this.lastSelectedIndex = index;
    if (selectedIndexes.has(index)) selectedIndexes.delete(index);
    else selectedIndexes.add(index);
  } else {
    selectedIndexes.clear();
    selectedIndexes.add(index);
    this.lastSelectedIndex = index;
  }
}

async changeSelectedIndex(delta: number, shiftKey: boolean) {
  const detailViewStore = detailViewModuleStore();
  const photoStore = photoModuleStore();
  let nextIndex = this.lastSelectedIndex + delta;
  if (nextIndex < 0) nextIndex = 0;
  if (nextIndex > photoStore.idList.length - 1) nextIndex = photoStore.idList.length - 1;
  if (detailViewStore.detailVisible)
    await detailViewStore.showDetailView(nextIndex);
  this.selectIndex(nextIndex, false, shiftKey);
}
```

顶栏「跳转至」回车后把 `lastSelectedIndex` 设成那个下标：

```ts
const jumpTo = (value: number, context) => {
  selectStore.selectIndex(value, false, false);
  context.e.target.blur();
  context.e.stopPropagation();
};
```

筛选记忆是老前端 `photoFilter` store 的 `persist: true`。刷新后收藏、只看视频、排序、当前日期、目录、标签、人脸、是否在回收站都还在。新前端收藏、只看视频、排序和当前目录写在页面本地状态里，刷新即丢。回收站开关已经放在 `photoFilter` store 里，同样没有 `persist`。

## 3. 整目录上传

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
