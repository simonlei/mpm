# mpm-vue3 有、mpm-go/web 没有的功能

对比范围是两个前端：`mpm-vue3` 和 `mpm-go/web`。后端以 `mpm-go` 为准。`mpm-vue3` 删除后，仍可按下面的片段把这些交互补回 `mpm-go/web`。路径是删除前的源码位置。

两边都已经有的能力不再展开：登录、按时间浏览、按相册浏览、地图、人脸列表（改名、收藏、隐藏、按名字过滤）、活动的新建编辑删除、标签筛选和编辑、只看收藏、只看视频、按 id / 拍摄时间 / 大小 / 宽高排序、单张照片改描述和拍摄时间、旋转、下载原图、播放视频、详情里画人脸框并改人名、批量收藏、批量加入已有活动、批量删除、Ctrl / Shift 点选、回收站按时间线浏览和清空、按文件上传图片和视频。

`mpm-go/web/src/api/index.ts` 里已经封装、页面还没调用的接口：`moveFolderApi`、`mergeFaceApi`、`removePhotoFaceInfoApi`、`rescanFaceApi`，以及 `updateFaceApi` 的 `selected_face`。用户的创建、列表、编辑、删除连封装都没有。

老前端请求体多用驼峰（`fromPath`、`faceId`、`toDate`）。Go 收的是蛇形（`from_path`、`face_id`、`to_date`）。下面片段保持 Vue 原文，接到新前端时改用 `mpm-go/web` 里已有的 API 字段名。

## 总览

| 能力 | 老前端入口 | 新前端现状 |
| --- | --- | --- |
| 改自己的姓名和密码；管理员创建、列表、编辑、删除用户 | `/user/index`、`/user/create`、`/user/list`、`/user/edit/:id` | 只有登录和退出 |
| 对选中的多张照片一起改时间、描述、经纬度 | 照片网格右键 | 时间和描述只能在详情里改一张；经纬度只展示 |
| 用当前照片的时间和坐标新建活动，并带上 `fromPhoto` | 详情悬停卡片上的定位按钮 | 活动页是空表单，`fromPhoto` 固定为 `0`。把照片挂到已有活动两边都有 |
| 拖拽目录，选择移动或合并 | 相册树 `draggable` + `@drop` | `moveFolderApi` 未使用，相册树不能拖 |
| 回收站作为全局开关，日期 / 相册 / 人脸都能看已删除内容；整目录恢复 | 顶栏回收站按钮；目录右键「恢复目录」 | 回收站只有时间线，按张恢复。文件夹页只加载未删除目录 |
| 合并人脸、把当前照片设为代表脸、对当前照片重扫、删掉某个人脸框 | 人脸侧栏、详情按钮、人脸框关闭 | 四个接口已封装，页面未调用 |
| 网格方向键、Shift 扩选、Enter 打开、`c` 复制缩略图、`d` 删除、`r` 旋转、跳到第 N 张 | `KeyBoardListener.vue`、顶栏数字框 | 只有大图查看器里的左右键和 Esc |
| 筛选条件刷新后还在 | `photoFilter` store，`persist: true` | 筛选写在页面本地状态里 |
| 选整个目录上传，最多 10 个并发 | 顶栏上传按钮，`webkitdirectory` | 逐个文件或拖文件，最多 100 个，传完一个再传下一个 |

## 1. 用户管理

普通用户可以改自己的姓名、密码、是否管理员标记。管理员另外有创建、列表、编辑、删除。非管理员看不到 `roleCode: 'admin'` 的路由。

来源：`mpm-vue3/src/api/users.ts`、`mpm-vue3/src/router/modules/user.ts`、`mpm-vue3/src/store/modules/permission.ts`、`mpm-vue3/src/pages/user/PasswordEditor.vue`、`mpm-vue3/src/pages/user/list.vue`。个人中心页只是把当前用户传给 `PasswordEditor`，`isCreate` 为 false。

```ts
const Api = {
  CheckPassword: '/checkPassword',
  CreateOrUpdateUser: '/createOrUpdateUser',
  LoadUsers: '/loadUsers',
  LoadUser: '/loadUser',
  DeleteUser: '/deleteUser',
};

export function loadUser(id: number) {
  return request.post<User>({ url: Api.LoadUser, data: { id: id } });
}

export function deleteUser(id: number) {
  return request.post<Boolean>({ url: Api.DeleteUser, data: { id: id } });
}

export function loadUsers() {
  return request.post<User[]>({ url: Api.LoadUsers, });
}

export function createOrUpdateUser(user: User) {
  return request.post<Boolean>({ url: Api.CreateOrUpdateUser, data: user });
}
```

`User` 字段：`id`、`account`、`isAdmin`、`name`、`passwd`、`faceId`、`signature`。表单实际提交的是 `account`、`name`、`isAdmin`、`passwd`，编辑时再带上 `id`。创建时登录名可改，编辑时登录名禁用。密码创建时必填；编辑时留空表示不改。确认密码必须和密码一致。

```ts
const onSubmit = ({validateResult, firstError, e}) => {
  e.preventDefault();
  if (validateResult === true) {
    const user = {} as User;
    Object.assign(user, formData);
    if (props.id != null) user.id = props.id;
    createOrUpdateUser(user).then(() => MessagePlugin.success('提交成功'))
    .catch((ex) => {
      MessagePlugin.error('失败 ' + ex)
    });
  } else {
    MessagePlugin.warning(firstError);
  }
};
```

管理员路由：

```ts
{
  path: 'create',
  name: 'CreateUser',
  component: () => import('@/pages/user/create.vue'),
  meta: {title: '创建用户', roleCode: 'admin',},
},
{
  path: 'list',
  name: 'ListUser',
  component: () => import('@/pages/user/list.vue'),
  meta: {title: '用户列表', roleCode: 'admin',},
},
{
  path: 'edit/:id',
  name: 'EditUser',
  component: () => import('@/pages/user/edit.vue'),
  meta: {title: '编辑用户', roleCode: 'admin', hidden: true},
},
```

```ts
function filterPermissionsRouters(routes: Array<RouteRecordRaw>, isAdmin: Boolean) {
  const res = [];
  const removeRoutes = [];
  routes.forEach((route) => {
    const children = [];
    route.children?.forEach((childRouter) => {
      const roleCode = childRouter.meta?.roleCode || childRouter.name;
      if ((!isAdmin && ('admin' == roleCode))) {
        removeRoutes.push(childRouter);
      } else {
        children.push(childRouter);
      }
    });
    if (children.length > 0) {
      route.children = children;
      res.push(route);
    }
  });
  return {accessedRouters: res, removeRoutes};
}
```

列表页拉 `/loadUsers`，编辑跳到 `/user/edit/${row.id}`，删除调用 `deleteUser(row.id)` 后重新拉列表。

## 2. 批量修改选中照片的时间、描述、经纬度

网格右键对 `selectedIndexes` 里的每张已加载照片调用 `updateImage`。没选中时提示「请选中照片后再试」。时间对话框的初始值取最后选中的那张的 `taken_date`。经纬度按 `纬度,经度` 拆成两项，不是两项就报错。

来源：`mpm-vue3/src/pages/dashboard/photos/components/PhotoItemContextMenu.vue`、`mpm-vue3/src/store/modules/photo-module.ts`、`mpm-vue3/src/api/photos.ts`。

```ts
function changePhotoDate() {
  if (selectModule.lastSelectedIndex == -1) {
    MessagePlugin.warning('请选中照片后再试');
    return;
  }
  let index = selectModule.lastSelectedIndex;
  photoModule.getPhotoById(photoModule.idList[index].id, index).then(photo => {
    dlgStore.datePicked = photo.taken_date;
    dlgStore.datePickerDlg = true;
    dlgStore.whenDateConfirmed((selectedDate: string) => {
      photoModule.updateSelectedPhotos({"taken_date": selectedDate}, ` 拍摄时间到 ${selectedDate}`);
    });
  });
}

function changePhotoGis() {
  if (selectModule.lastSelectedIndex == -1) {
    MessagePlugin.warning('请选中照片后再试');
    return;
  }
  dlgStore.textInputTitle = '请输入纬度,经度，例如 22.57765,113.9504277778';
  dlgStore.textInputDlg = true;
  dlgStore.whenInputConfirmed((inputValue: string) => {
    const values = inputValue.split(',');
    if (values == null || values.length != 2) {
      MessagePlugin.error('请按照 纬度,经度 模式来输入');
    } else {
      photoModule.updateSelectedPhotos(
        {'latitude': values[0], 'longitude': values[1]}, ` GIS信息到 ${inputValue}`);
    }
  });
}

function changePhotoDesc() {
  if (selectModule.lastSelectedIndex == -1) {
    MessagePlugin.warning('请选中照片后再试');
    return;
  }
  dlgStore.textAreaTitle = '请输入描述信息';
  dlgStore.textAreaDlg = true;
  dlgStore.whenTextAreaConfirmed((inputValue: string) => {
    photoModule.updateSelectedPhotos({'description': inputValue}, ` 描述信息到 ${inputValue}`);
  });
}
```

右键菜单四项：修改选中照片的时间、描述、GIS、活动。活动那一项打开活动选择框，选中后写 `activity`。见下一节开头的 `watch(selectedActivityId)`。

「应用已复制的 GIS 及时间信息」在这个菜单里是注释掉的，照片上不能用。目录上的同名操作见第 4 节，而且复制入口本身没接到按钮上。

批量写回：

```ts
async updateSelectedPhotos(properties: {}, reason: string) {
  const selectStore = selectModuleStore();
  for (const number of selectStore.selectedIndexes) {
    let item = this.picsMap.get(this.idList[number].id);
    if (item != null) {
      const result = await updatePhoto(item, properties);
      Object.assign(item, result);
      NotifyPlugin.info({title: `已修改照片 ${reason}`});
    }
  }
}

export function updatePhoto(photo: Photo, properties: {}) {
  Object.assign(properties, {id: photo.id});
  return request.post<Photo>({url: '/updateImage', data: properties});
}
```

同一套选区还用来批量旋转，快捷键 `r` 会走到这里：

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

新前端详情里已经能对一张照片做旋转、改描述、改时间。缺的是对当前选区一次改时间、描述、经纬度，以及一次旋转多张。

## 3. 从当前照片创建活动

悬停卡片在照片还没有 `activity` 时可以「以当前照片创建活动」。开始、结束日期都填这张照片的 `taken_date`，经纬度照抄，`fromPhoto` 是这张照片的 id。对话框在 `startDate != null` 时出现，保存或取消后把 `startDate` 清掉用来关掉。

来源：`mpm-vue3/src/pages/dashboard/photos/components/PhotoDescribeTable.vue`、`mpm-vue3/src/pages/activity/ActivityEditDialog.vue`、`mpm-vue3/src/api/activity.ts`、`mpm-vue3/src/api/model/activityModel.ts`。

```ts
function createActivity() {
  activity.startDate = photo.taken_date;
  activity.endDate = photo.taken_date;
  activity.latitude = photo.latitude;
  activity.longitude = photo.longitude;
  activity.fromPhoto = photo.id;
}
```

```ts
export interface ActivityModel {
  id?: number;
  name?: string;
  description?: string;
  startDate?: Date;
  endDate?: Date;
  latitude?: number;
  longitude?: number;
  fromPhoto?: number;
}

export function createOrUpdateActivity(activity: ActivityModel) {
  return request.post<number>({
    url: '/createOrUpdateActivity', data: {
      activity: activity,
      fromPhoto: activity.fromPhoto,
    }
  });
}
```

把已有活动套到选中照片上，是另一条路径，新前端已经有：

```ts
watch(selectedActivityId, (newVal) => {
  photoModule.updateSelectedPhotos(
    { 'activity': selectedActivityId.value },
    `已应用活动`);
});
```

新前端 `Activities.vue` 保存时写的是 `fromPhoto: 0`，也不会用当前照片预填日期和坐标。

## 4. 目录拖拽、整目录恢复、回收站全局开关

### 拖拽移动或合并

相册树打开 `draggable`。松手后对话框的确认是移动（`merge: false`），取消是合并（`merge: true`），关闭则只刷新树、不请求。

来源：`mpm-vue3/src/pages/dashboard/photos/components/FolderTree.vue`、`mpm-vue3/src/api/photos.ts`。

```vue
<t-tree ref="tree" :data="TREE_DATA" :expand-level="1" :keys="KEYSX"
        :load="load" :onActive="treeActive" activable draggable
        expand-on-click-node
        hover @drop="dropFolder">
```

```ts
function dropFolder(ctx: {}) {
  const fromNode = ctx['dragNode'];
  const toNode = ctx['dropNode'];
  const confirmDialog = DialogPlugin.confirm({
    header: '移动文件夹还是合并文件夹？',
    body: '请选择是移动文件夹还是合并文件夹',
    confirmBtn: '移动',
    cancelBtn: '合并',
    onConfirm: async ({e}) => {
      await moveFolder(fromNode.data.path, toNode.data.id, false);
      TREE_DATA.value = await getFolderTreeWithRoot();
      confirmDialog.hide();
    },
    onCancel: async ({e}) => {
      await moveFolder(fromNode.data.path, toNode.data.id, true);
      TREE_DATA.value = await getFolderTreeWithRoot();
      confirmDialog.hide();
    },
    onClose: async ({e, trigger}) => {
      TREE_DATA.value = await getFolderTreeWithRoot();
      confirmDialog.hide();
    },
  });
}

export function moveFolder(fromPath: string, toId: number, merge: boolean) {
  return request.post({
    url: '/moveFolder',
    data: {fromPath: fromPath, toId: toId, merge: merge},
  })
}
```

Go 的字段是 `from_path`、`to_id`（字符串）、`merge`。`mpm-go/web` 的 `moveFolderApi` 已经按这个形状封装。

### 整目录丢进回收站或恢复

目录右键最后一项的文案随 `filterStore.trashed` 变化。`switchTrashFolder` 的 `to` 是目标状态：当前在回收站里则恢复（`to: false`）。

来源：`mpm-vue3/src/pages/dashboard/photos/components/FolderTreeContextMenu.vue`。

```ts
async function deleteSelectedFolder(value: string) {
  const confirmDia = DialogPlugin({
    header: filterStore.trashed ? '确认恢复目录？' : '确认删除目录？',
    body: filterStore.trashed ? '将目录下所有照片恢复？' : '将目录下所有照片移入回收站？',
    confirmBtn: '确认',
    cancelBtn: '取消',
    onConfirm: async ({e}) => {
      const result = await switchTrashFolder(!filterStore.trashed, value);
      if (result > 0) {
        filterStore.change({path: ''});
        MessagePlugin.success(`已处理照片${result}`);
      }
      confirmDia.hide();
    },
    onClose: ({e, trigger}) => {
      confirmDia.hide();
    },
  });
  confirmDia.show();
}

export function switchTrashFolder(to: boolean, path: string) {
  return request.post<number>({url: '/switchTrashFolder', data: {to: to, path: path}});
}
```

同一菜单里还有「修改目录下所有照片时间」和「修改目录下所有照片 GIS」。这两项新前端文件夹页已经有。第三项「应用已复制的 GIS 和时间信息到目录下所有照片」依赖剪贴板 store：

```ts
export const gisDateClipboardStore = defineStore('gisDateClipboard', {
  state: () => {
    return {
      latitude: String,
      longitude: String,
      taken_date: Date,
    }
  },
  persist: true,
});

function changeGisAndDateInFolder() {
  const confirmDialog = DialogPlugin.confirm({
    header: '确定应用 GIS 及时间信息？',
    body: `GIS: ${gisDateClipboard.latitude}, ${gisDateClipboard.longitude}\n 时间：${gisDateClipboard.taken_date}`,
    confirmBtn: '确定',
    onConfirm: async ({e}) => {
      let count = await updateFolderDate(props.node.data.path, gisDateClipboard.taken_date.toString());
      count = await updateFolderGis(props.node.data.path,
        gisDateClipboard.latitude.toString(), gisDateClipboard.longitude.toString());
      confirmDialog.hide();
    },
  });
}
```

`PhotoDescribeTable.vue` 里的 `copyGisLocation()` 会写入这个 store，并把 `纬度,经度` 放进系统剪贴板，但模板里没有按钮调用它。照片右键的「应用已复制的 GIS」也注释掉了。所以删除前，用户实际上填不进这块剪贴板。

### 回收站是筛选，不是单独一页

顶栏按钮翻转 `photoFilter.trashed`。日期树、相册树、照片列表都读这个字段，所以三个视图都能看已删除内容。

来源：`mpm-vue3/src/layouts/components/SwitchTrashButton.vue`、`mpm-vue3/src/store/modules/photo-filter.ts`。

```ts
function switchTrash() {
  filterStore.change({trashed: !filterStore.trashed});
}

export const photoFilterStore = defineStore('photoFilter', {
  state: () => {
    return {
      trashed: false,
      star: null,
      video: null,
      order: "-taken_date",
      dateKey: null,
      path: null,
      tag: null,
      faceId: null,
    }
  },
  actions: {
    change(values: {}) {
      Object.assign(this, values);
      return values;
    },
  },
  persist: true,
});
```

`getPics`、`getPicsDate`、`getFoldersData` 都带上 `trashed` 和 `star`。新前端回收站页自己传 `trashed: true`，并且只有时间线，没有按相册或人脸看回收站，也没有整目录恢复。

## 5. 人脸：合并、代表脸、重扫、删掉一个框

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

## 6. 网格快捷键、跳到第 N 张、筛选记忆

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

筛选记忆就是第 4 节那个 `photoFilter` store 的 `persist: true`。刷新后收藏、只看视频、排序、当前日期、目录、标签、人脸、是否在回收站都还在。新前端这些值在 `Photos.vue`、`Albums.vue` 的 `reactive` 里，刷新即丢。

## 7. 整目录上传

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
