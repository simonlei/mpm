# mpm-server 有、mpm-go 没有的功能

对比范围是两个后端：`mpm-server`（Spring Boot）和 `mpm-go`（Gin）。前端 `mpm-vue3`、`mpm-go/web` 只用来判断某条接口现在还有没有人调用。

两边都已经具备的能力不再展开：照片列表与筛选、上传与去重、黑名单、回收站与清空进度、文件夹移动与合并、标签、活动、用户登录与管理、人脸检测/命名/合并、地图 GeoJSON、COS 代理、视频转码。`mpm-go` 另有的接口（按 id 取照片、删除活动、宽高为 0 的修复、强制修复）也不在本文范围内。

下文保留 Java 原文，`mpm-server` 删除后仍可按这些片段补实现。路径是删除前的源码位置。

结论：当前前端主路径依赖的接口，Go 基本都有。Java 多出来的，主要是几条没有前端调用的查询/修复接口，一批写好但定时任务已注释的回填作业，以及人脸库初始化、缩略图 Content-Type、南纬照片地图这几处行为。

## 1. Go 没有对应实现的接口

| 接口 | Java 行为 | 现状 |
| --- | --- | --- |
| `POST /api/getParentPathsForPhoto` | 传入照片 id，返回这张照片所在的各个父目录（`t_files`） | `mpm-vue3`、`mpm-go/web` 都没有调用 |
| `POST /api/getFolderPaths` | 传入目录 id，沿 `parentId` 走到根，返回从根到该目录的 id 列表 | 同上，没有调用方 |
| `POST /api/getPicIndex` | 在与 `getPics` 相同的筛选、排序条件下，返回某张照片的下标（从 0 开始） | 同上。实现依赖 `getPics` 在带 `idRank` 时用 `rank() over (...)` 算出名次 |
| `POST /api/loadMarkers` | 返回未删除且 `latitude is not null` 的照片：`id, name, latitude, longitude, rotate` | 地图实际走的是两边都有的 `GET /geo_json_api/loadMarkersGeoJson`。`mpm-vue3` 里 `loadMarkers()` 已写好，`PhotoMap.vue` 中的调用被注释 |
| `GET /api/fixPic/{picId}` | 用 COS 的 `imageInfo` 和 `exif` 回填宽高、拍摄时间、经纬度，再走万象 `imageMogr2/thumbnail/2560x1440` 重建 `small/` 缩略图 | Go 的 `GET /api/fixZeroDimensionPhotos`、`POST /api/forceFixPhotoById` 修的是宽高和本地缩略图，不按 COS EXIF 回填拍摄时间和 GPS |

来源：`mpm-server/src/main/java/org/mpm/server/pics/PicsController.java`。

```java
@PostMapping("/api/getParentPathsForPhoto")
public List<EntityFile> getParentPathsForPhoto(@RequestBody Long photoId) {
    Sql sql = Sqls.create("Select * from t_files where id in "
            + "( select distinct parentId from t_files where photoId=@photoId)");
    sql.setParam("photoId", photoId).setEntity(dao.getEntity(EntityFile.class));
    sql.setCallback(Sqls.callback.entities());
    dao.execute(sql);
    return sql.getList(EntityFile.class);
}

/**
 * 返回 path 从root开始的id列表
 */
@PostMapping("/api/getFolderPaths")
public List<Long> getFolderPaths(@RequestBody Long pathId) {
    List<Long> paths = new ArrayList<>();
    paths.add(pathId);
    EntityFile entityFile = dao.fetch(EntityFile.class, pathId);
    while (entityFile.getParentId() != null) {
        paths.add(0, entityFile.getParentId());
        entityFile = dao.fetch(EntityFile.class, entityFile.getParentId());
    }
    return paths;
}

@PostMapping("/api/getPicIndex")
public Long getPicIndex(@RequestBody GetPicIndexRequest req) {
    req.condition.setIdRank(req.picId);
    return MyUtils.parseLong("" + getPics(req.condition).get("r"), 1L) - 1;
}

@PostMapping("/api/loadMarkers")
public List loadMarkers() {
    Sql sql = Sqls.create("""
                    select id, name, latitude, longitude, rotate
                    from t_photos where latitude is not null and trashed=false
                    """)
            .setCallback(Sqls.callback.records());
    dao.execute(sql);
    return sql.getList(Record.class);
}

@GetMapping("/api/fixPic/{picId}")
public String fixPic(@PathVariable("picId") Long picId) {
    EntityPhoto photo = dao.fetch(EntityPhoto.class, picId);
    return picsService.fixPhoto(photo);
}

@Data
static class GetPicIndexRequest {
    GetPicsRequest condition;
    Long picId;
}

@Data
static class GetPicsRequest {
    Boolean star;
    Boolean video;
    Boolean trashed;
    Integer start;
    Integer size;
    String order;
    String dateKey;
    String path;
    Long idRank;
    String tag;
    Boolean idOnly;
    Integer faceId;
}
```

`getPicIndex` 把 `picId` 写入 `condition.idRank`，再走 `getPics` 的排名分支。返回值是名次减 1。筛选条件与普通列表相同（回收站、收藏、视频、路径、标签、人脸、日期、排序）。排名 SQL 没有带上列表查询里的 `join`（目录、人脸），这两类筛选下的名次在 Java 里也不完整。

```java
} else {
    sql = Sqls.create("""
            select id, r from (
                select distinct t_photos.id, rank() over (order by $sortedBy $desc) as r
                from t_photos
                $condition) t
            where id=@id
            """);
    sql.setVar("sortedBy", sortedBy).setVar("desc", desc ? "desc" : "asc")
            .setParam("id", req.idRank).setCondition(cnd);
    sql.setCallback(Sqls.callback.map());
    log.info("Sql is " + sql);
    dao.execute(sql);
    return (Map) sql.getResult();
}
```

Go 的 `GetPicsRequest` 能解出 `idRank`，`mpm-go/pics.go` 里 `IdRank != 0` 的分支是空注释，上面这段 SQL 没有落地。

`fixPic` 的实现在 `mpm-server/src/main/java/org/mpm/server/pics/PicsService.java`。它用 COS 数据万象的 `imageInfo`、`exif` 回填，再按同一条万象规则重建缩略图，并改 `small/{name}` 的 Content-Type。

```java
public String fixPhoto(EntityPhoto photo) {
    // fix pic's height/width and thumb
    String key = "/origin/" + photo.getName();
    setInfosFromCos(key, photo);
    dao.updateIgnoreNull(photo);
    generateSmallPic(key, photo.getName());
    return "ok";
}

void setInfosFromCos(String key, EntityPhoto photo) {
    setImageInfo(key, photo);

    Map exifInfo = getExifInfo(key);
    if (exifInfo.get("error") != null) {
        return;
    }
    String dateTime = MyUtils.cell(exifInfo, "DateTime.val");
    Date date = MyUtils.parseDate(dateTime, "yyyy:MM:dd HH:mm:ss");
    if (date != null) {
        photo.setTakenDate(date.toInstant().atZone(ZoneId.systemDefault()).toLocalDateTime());
    }
    Double latitude = parseGps(MyUtils.cell(exifInfo, "GPSLatitude.val"));
    if (latitude != null) {
        photo.setLatitude(latitude);
    }
    Double longitude = parseGps(MyUtils.cell(exifInfo, "GPSLongitude.val"));
    if (longitude != null) {
        photo.setLongitude(longitude);
    }
}

private void setImageInfo(String key, EntityPhoto photo) {
    try {
        Map imageInfo = getImageInfo(key);
        photo.setWidth(MyUtils.parseInt(imageInfo.get("width"), 0));
        photo.setHeight(MyUtils.parseInt(imageInfo.get("height"), 0));
    } catch (Exception e) {
        log.error("Can't set image info ", e);
    }
}

Double parseGps(String str) {
    try {
        String[] strs = str.split(" ");
        return (Double) El.eval("1.0*" + strs[0]) + (Double) El.eval("1.0*" + strs[1]) / 60
                + (Double) El.eval("1.0*" + strs[2]) / 3600;
    } catch (Exception e) {
        return null;
    }
}

public Map getImageInfo(String key) throws IOException {
    return getCosWithRule(key, "imageInfo");
}

public Map getExifInfo(String key) {
    return getCosWithRule(key, "exif");
}

private Map getCosWithRule(String key, String rule) {
    GetObjectRequest getObj = new GetObjectRequest(bucket, key);
    getObj.putCustomQueryParameter(rule, null);
    COSObject object = cosClient.getObject(getObj);
    return (Map) Json.fromJson(Streams.utf8r(object.getObjectContent()));
}

void generateSmallPic(String key, String name) {
    ImageProcessRequest request = getImageProcessRequest(key, name);
    CIUploadResult result = cosClient.processImage(request);
    String format = result.getProcessResults().getObjectList().get(0).getFormat();
    ObjectMetadata metadata = new ObjectMetadata();
    metadata.setContentType("image/" + format);
    cosClient.updateObjectMetaData(bucket, "small/" + name, metadata);
    log.info("ci upload result: " + Json.toJson(result));
}

private ImageProcessRequest getImageProcessRequest(String key, String name) {
    ImageProcessRequest request = new ImageProcessRequest(bucket, key);
    PicOperations picOperations = new PicOperations();
    picOperations.setIsPicInfo(1);
    List<Rule> ruleList = new ArrayList<>();
    Rule rule1 = new Rule();
    rule1.setBucket(bucket);
    rule1.setFileId("/small/" + name);
    rule1.setRule("imageMogr2/thumbnail/2560x1440"
            + (Strings.isEmpty(smallFormat) ? "" : "|imageMogr2/format/" + smallFormat));
    ruleList.add(rule1);
    picOperations.setRules(ruleList);
    request.setPicOperations(picOperations);
    return request;
}
```

`smallFormat` 来自配置 `smallphoto.format`，空则不加 format 规则。Go 的 `generateSmallPic` 有同样的万象规则，成功后不更新 Content-Type；失败时改在本地生成 JPEG。Go 上传路径里的 `setInfosFromCos` 已有 EXIF 回填，缺的是按照片 id 再跑一遍并重建缩略图的入口。

## 2. 已实现、定时任务已关闭的后台作业

`CronService` 里只有人脸检测还挂着调度。Go 启动后同样每 5 秒跑 `detectFaces`。下面几项 Java 有完整实现，调度注解已注释，Go 没有对应扫描。

来源：`mpm-server/src/main/java/org/mpm/server/cron/CronService.java`。

```java
// @Scheduled(cron = "0 0 0 * * *")
void refreshGisToken() {
    gisService.refreshToken();
}

// @Scheduled(fixedDelay = 5000)
void checkPhotoGeos() {
    if (gisService.hasToken()) {
        geoChecker.checkPhotoGeos();
    }
}

// @Scheduled(fixedDelay = 5000)
void checkPhotoDates() {
    /*
     geoChecker.checkPhotoDates();
     geoChecker.generateSmallPhotos();
    */
    geoChecker.clearDuplicateDescs();
    // 还要再查一遍拿到了gps信息但是没获取地址的
    // select * from t_photos where latitude is not null and address is null limit 10;
}

@Scheduled(fixedDelay = 5000)
void detectFaces() {
    faceService.detectFaces();
}
```

`checkPhotoDates` 的方法体里，日期回填和缩略图重建又被注释掉了，真正会执行的只有 `clearDuplicateDescs`。而整个 `checkPhotoDates` 方法的 `@Scheduled` 也是注释，所以现在一次都不会跑。

| 作业 | 作用 | 进度键 |
| --- | --- | --- |
| `checkPhotoGeos` | 找出 `media_type=photo` 且纬度为 null 的照片，从 COS 下载后重读 EXIF，回填拍摄时间、经纬度，并调用腾讯地图反查地址 | `lastCheckId` |
| `checkPhotoDates` | 对照片重跑 COS EXIF，回填拍摄时间与 GPS | `lastDateCheckId` |
| `generateSmallPhotos` | 按 id 递增，为照片重建 `small/` 缩略图 | `lastRegenerateSmallPhotosCheckId` |
| `clearDuplicateDescs` | 把 `description` 按行拆开，去掉空行和重复行后再写回 | `lastDuplicateDescsCheckId` |
| `refreshGisToken` | 把腾讯地图调用计数重置为 8000 | 无，内存计数 |

扫描器按 `t_meta` 里的进度键记住上次处理到的照片 id，每次取下一批。来源：`mpm-server/src/main/java/org/mpm/server/cron/PhotoTaskScanner.java`。Go 的 `scanPhotoDoTask` 只被人脸检测使用，没有 `cnd` 过滤参数。

```java
public void scanPhotoDoTask(String taskName, PhotoTask task, int pageSize, boolean ignoreError, Cnd cnd) {
    try {
        EntityMeta meta = dao.fetch(EntityMeta.class, taskName);
        long lastId = meta == null ? 0 : Long.parseLong(meta.getValue());
        List<EntityPhoto> photos = dao.query(EntityPhoto.class, Cnd.where("id", ">", lastId)
                .and(cnd == null ? new Static("1=1") : cnd.where())
                .orderBy("id", "asc"), new Pager(1, pageSize));
        if (photos.isEmpty()) {
            return;
        }
        for (EntityPhoto p : photos) {
            try {
                task.dealPhoto(p);
            } catch (Exception e) {
                if (ignoreError) {
                    log.error("Task {} can't deal with photo {}", taskName, p.getId());
                } else {
                    throw e;
                }
            }
            lastId = p.getId();
            saveMeta(taskName, meta, lastId);
        }
        log.info("{} {}", taskName, lastId);
    } catch (Exception e) {
        throw new RuntimeException(e);
    }
}
```

四个作业的实现在 `mpm-server/src/main/java/org/mpm/server/pics/GeoChecker.java`。`checkPhoto` 下载的对象键是 `origin/{name}`。

```java
public void checkPhotoGeos() {
    photoTaskScanner.scanPhotoDoTask("lastCheckId",
            this::checkPhoto, 20, true, Cnd.where("media_type", "=", "photo").and(Exps.isNull("latitude")));
}

private void checkPhoto(EntityPhoto p) throws IOException {
    File tmpFile = null;
    try {
        tmpFile = File.createTempFile(p.getName(), "" + Math.random());
        picsService.saveCosFile("origin/" + p.getName(), tmpFile);
        picsService.setInfosFromCos("origin/" + p.getName(), p);
        picsService.setInfosFromFile(tmpFile, p);
        dao.updateIgnoreNull(p);
        if (p.getLatitude() != null) {
            log.info("Update photo " + p.getId());
        }
    } finally {
        if (tmpFile != null) {
            tmpFile.delete();
        }
    }
}

public void checkPhotoDates() {
    photoTaskScanner.scanPhotoDoTask("lastDateCheckId", (p) -> {
        picsService.setInfosFromCos("origin/" + p.getName(), p);
        dao.updateIgnoreNull(p);
    }, 20, true, Cnd.where("media_type", "=", "photo"));
}

public void generateSmallPhotos() {
    photoTaskScanner.scanPhotoDoTask("lastRegenerateSmallPhotosCheckId", (p) -> {
        picsService.generateSmallPic("origin/" + p.getName(), p.getName());
    }, 200, true, Cnd.where("media_type", "=", "photo"));
}

public void clearDuplicateDescs() {
    photoTaskScanner.scanPhotoDoTask("lastDuplicateDescsCheckId", (p) -> {
        p.setDescription(removeDuplicate(p.getDescription()));
        dao.updateIgnoreNull(p);
    }, 200, true, null);
}

String removeDuplicate(String desc) {
    if (desc == null) {
        return "";
    }
    String[] strings = desc.split("\n");
    List<String> newDescList = new ArrayList<>();
    for (String s : strings) {
        s = s.trim();
        if (Strings.isBlank(s) || newDescList.contains(s)) {
            continue;
        }
        newDescList.add(s);
    }
    return String.join("\n", newDescList);
}
```

本地文件 EXIF 用 metadata-extractor。有 GPS 时会调腾讯地图写 `address`。来源仍是 `PicsService.java`。Go 上传时的 `setInfosFromFile` 已有等价逻辑，缺的是对存量照片的扫描。

```java
public String saveCosFile(String key, File tmpFile) throws FileNotFoundException {
    COSObject cosObj = cosClient.getObject(bucket, key);
    String contentType = cosObj.getObjectMetadata().getContentType();
    Streams.writeAndClose(new FileOutputStream(tmpFile), cosObj.getObjectContent());
    return contentType;
}

public void setInfosFromFile(File file, EntityPhoto photo) {
    if (photo.getTakenDate() == null) {
        photo.setTakenDate(
                Instant.ofEpochMilli(file.lastModified()).atZone(ZoneId.systemDefault()).toLocalDateTime());
    }
    try {
        Metadata metadata = ImageMetadataReader.readMetadata(file);
        setDate(photo, metadata);
        GpsDirectory gpsDirectory = metadata.getFirstDirectoryOfType(GpsDirectory.class);
        if (gpsDirectory != null && gpsDirectory.getGeoLocation() != null) {
            photo.setLatitude(gpsDirectory.getGeoLocation().getLatitude());
            photo.setLongitude(gpsDirectory.getGeoLocation().getLongitude());
            photo.setAddress(gisService.getAddress(photo.getLatitude(), photo.getLongitude()));
        }
    } catch (Throwable e) {
        log.error("Can't read exif info", e);
    }
}

private void setDate(EntityPhoto photo, Metadata metadata) {
    try {
        ExifSubIFDDirectory directory = metadata.getFirstDirectoryOfType(ExifSubIFDDirectory.class);
        if (directory != null && directory.getDateOriginal() != null) {
            photo.setTakenDate(
                    directory.getDateOriginal().toInstant().atZone(ZoneId.systemDefault()).toLocalDateTime());
        }
    } catch (Exception e) {
        log.error("Can't read exif date", e);
    }
}
```

地图配额在 `mpm-server/src/main/java/org/mpm/server/pics/GisService.java`。`getAddress` 每次把计数减 1，计数耗尽也不拒绝请求。真正看 `hasToken()` 的只有已关闭的 `checkPhotoGeos`。Go 的 `getGisAddress` 里留了 `takeToken()` 的 TODO。

```java
public static final int GEO_API_LIMIT = 8000;
private int tokens = GEO_API_LIMIT;

public String getAddress(Double latitude, Double longitude) {
    takeToken();
    try {
        Map result = getAddressFromRemote(latitude, longitude);
        log.info("qqlbs result:" + result);
        return MyUtils.cell(result, "result.address");
    } catch (Exception e) {
        log.error("Can't get lbs address", e);
        return "";
    }
}

private Map getAddressFromRemote(Double latitude, Double longitude) {
    String requestStr = "key=" + qqlbsKey + "&location=" + latitude + "," + longitude;
    String sig = Lang.md5("/ws/geocoder/v1?" + requestStr + qqlbsToken);
    String url = "https://apis.map.qq.com/ws/geocoder/v1?key=" + qqlbsKey
            + "&location=" + latitude + "%2c" + longitude + "&sig=" + sig;
    log.info("Getting gis info from " + url);
    return (Map) Json.fromJson(Http.get(url).getContent());
}

public void refreshToken() {
    log.info("Reset token from " + tokens);
    tokens = GEO_API_LIMIT;
}

public boolean hasToken() {
    return tokens > 0;
}

public void takeToken() {
    tokens--;
}
```

`PicsService.checkSmallPhotos` 标了 `@Deprecated`，也没有挂到定时任务上。它按 `lastSmallPhotoCheckId` 每次处理 20 张：视频把对象从 `name` 拷到 `small/name` 再删源；照片走 `savePhotosOnCos`（拷到 `origin/`、生成缩略图、删源）。属于旧数据迁移。

```java
@Deprecated
public void checkSmallPhotos() {
    EntityMeta meta = dao.fetch(EntityMeta.class, "lastSmallPhotoCheckId");
    long lastId = meta == null ? 0 : Long.parseLong(meta.getValue());
    List<EntityPhoto> photos = dao.query(EntityPhoto.class, Cnd.where("id", ">", lastId)
            .orderBy("id", "asc"), new Pager(1, 20));
    for (EntityPhoto p : photos) {
        try {
            if (VIDEO.equals(p.getMediaType())) {
                cosClient.copyObject(bucket, p.getName(), bucket, "small/" + p.getName());
                cosClient.deleteObject(bucket, p.getName());
            } else {
                savePhotosOnCos(p.getName(), p);
            }
        } catch (Exception e) {
            log.error("Can't check photo:" + p.getId(), e);
        }
        lastId = p.getId();
    }
    if (meta == null) {
        meta = EntityMeta.builder().key("lastSmallPhotoCheckId").build();
    }
    meta.setValue("" + lastId);
    dao.insertOrUpdate(meta);
}
```

`PicsController.batchUpdatePics` 整段在块注释里，按年、月或目录批量改照片字段。改经纬度时会先反查地址。当前不是可调用接口。

```java
/*
// used in client
public void batchUpdatePics(boolean trashed, Map criteria, Map values) {
    String theYear = (String) criteria.get("theYear");
    String theMonth = (String) criteria.get("theMonth");
    String filePath = (String) criteria.get("filePath");
    if (values.get("longitude") != null || values.get("latitude") != null) {
        String address = getAddress(values);
        if (address != null) {
            values.put("address", address);
        }
    }

    if (filePath != null) {
        String s = "update t_photos inner join t_files on t_photos.id=t_files.photoId SET ";
        s += values.keySet().stream().map(k -> k + "=@" + k).collect(Collectors.joining(","));
        s += " where trashed=@isTrashed and t_files.path like @filePath";
        Sql sql = Sqls.create(s);
        for (Object k : values.keySet()) {
            sql.setParam((String) k, values.get(k));
        }
        sql.setParam("isTrashed", trashed).setParam("filePath", filePath + "%");
        dao.execute(sql);
    } else {
        Cnd cnd = Cnd.where("trashed", "=", trashed);
        cnd = theYear == null ? cnd : cnd.and("year(takenDate)", "=", theYear);
        cnd = theMonth == null ? cnd : cnd.and("month(takenDate)", "=", theMonth);
        dao.update(EntityPhoto.class, Chain.from(values), cnd);
    }
}
 */
```

## 3. 同名能力里 Java 多做的事

### 启动时创建人脸库

来源：`mpm-server/src/main/java/org/mpm/server/pics/FaceService.java`。`@PostConstruct` 调用腾讯云 `CreateGroup`，组名是 `faceGroup`，`isDev=true` 时为 `faceGroup-dev`。组已存在则忽略异常。

Go 检测、入库、合并时使用同一个组名，没有 `CreateGroup`。库是以前用 Java 建过的环境可以继续跑；只部署 Go 的新环境，第一次 `CreatePerson` 会因为人员库不存在而失败。

```java
@PostConstruct
public void init() {
    createFaceGroupIfNotExists();
}

void createFaceGroupIfNotExists() {
    try {
        CreateGroupRequest req = new CreateGroupRequest();
        req.setGroupId(getGroupName());
        req.setGroupName(getGroupName());
        iaiClient.CreateGroup(req);
    } catch (Exception e) {
        // do nothing.
    }
}

private String getGroupName() {
    return "faceGroup" + (isDev ? "-dev" : "");
}
```

### 缩略图的 Content-Type

万象处理成功后，Java 读取结果格式，把 `small/{name}` 的对象元数据改成 `image/{format}`。代码就是上一节 `generateSmallPic` 里的 `updateObjectMetaData`。Go 在 `mpm-go/pics_service.go` 的 `generateSmallPic` 里写明没找到对应的 Go SDK 调用。COS 处理失败时 Go 会改在本地生成 JPEG 再上传，这条路径是 Go 多出来的。

### 南纬、西经

Java 的标记条件在 `loadMarkers`：`latitude is not null and trashed=false`。GeoJSON 直接用这份列表，坐标是 `[longitude, latitude]`。

Go 的 `mpm-go/gis.go` 多了一个 `latitude>0`：

```sql
select id, name, latitude, longitude, rotate
from t_photos where latitude is not null and latitude>0 and trashed=false
```

地址反查同样。Java `getAddress` 不判断正负。Go 在纬度或经度 `<= 0` 时直接返回空字符串，不请求腾讯地图：

```go
func getGisAddress(latitude, longitude float64) string {
    // todo: takeToken();
    if latitude <= 0 || longitude <= 0 {
        return ""
    }
    // ...
}
```

南半球、本初子午线以西的照片，在 Java 上能标到地图并解析地址，在 Go 上不会。

### 跨域与本机免签名

来源：`mpm-server/src/main/java/org/mpm/server/conf/CorsConfig.java`。对全部路径允许任意 Origin、Header、Method。Go 没有 CORS 中间件。Go 进程自己托管前端静态文件时，页面和接口同源，不依赖这条配置；前端和接口分端口部署时需要另加。

```java
private CorsConfiguration buildConfig() {
    CorsConfiguration corsConfiguration = new CorsConfiguration();
    corsConfiguration.addAllowedOrigin("*");
    corsConfiguration.addAllowedHeader("*");
    corsConfiguration.addAllowedMethod("*");
    return corsConfiguration;
}

@Bean
public CorsFilter corsFilter() {
    UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/**", buildConfig());
    return new CorsFilter(source);
}
```

签名校验两边都有，算法都是 `md5(account + login_token + timestamp)`，时间戳有效期两边都还是 TODO。差别是 Java 在 `Host` 为 `127.0.0.1:8080` 时跳过 `/api` 签名。来源：`mpm-server/src/main/java/org/mpm/server/filter/AuthFilter.java`。`mpm-vue3` 的开发代理打到这个地址，因此本地可以不带 `Signature` 调 Java。Go 除 `/api/checkPassword` 外，`/api` 都要签名。

```java
public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain)
        throws IOException, ServletException {
    HttpServletRequest req = (HttpServletRequest) request;
    String host = req.getHeader("host");
    String uri = req.getRequestURI();
    log.info(host);
    if (!"127.0.0.1:8080".equals(host) && uri.startsWith("/api") && !uri.startsWith("/api/checkPassword")) {
        if (!userService.checkSignature(req.getHeader("Account"), "", req.getHeader("Signature"))) {
            throw new RuntimeException("签名不对，不允许访问 API");
        }
    }
    chain.doFilter(request, response);
}
```

### 丢进回收站的入参

两边都是把 `trashed` 取反。Java 的 body 是照片 `name`（COS 文件名）字符串数组。来源：`PicsController.java`。

```java
@PostMapping("/api/trashPhotos")
public int trashPhotos(@RequestBody List<String> names) {
    Criteria cri = Cnd.cri();
    cri.where().andInStrList("name", names);
    return dao.update(EntityPhoto.class, Chain.makeSpecial("trashed", " !trashed"), cri);
}
```

Go 的 body 是数字 `id` 数组，条件是 `id in (?)`。`mpm-vue3` 传的是 `name`，`mpm-go/web` 传的是 `id`。功能都在，旧前端不能直接打到 Go 的这个接口上。

## 4. 不计入缺失

这些容易被看成缺口，实际不是「Java 有而 Go 没有的产品功能」。片段留在这里，避免删目录后对不上号。

`GoProxyController` 把 Java 未声明的 `POST /api/**` 转到 `localhost:18880`，并加上请求头 `FromTeko: true`。超时 1 小时。这是 Java 调用 Go。

```java
@PostMapping("/api/**")
public ResponseEntity goProxy(HttpServletRequest request) throws IOException {
    StringBuilder body = new StringBuilder();
    Streams.readAndClose(new InputStreamReader(request.getInputStream()), body);
    Header header = Header.create();
    Enumeration<String> headerNames = request.getHeaderNames();
    while (headerNames.hasMoreElements()) {
        String name = headerNames.nextElement();
        header.set(name, request.getHeader(name));
    }
    header.set("FromTeko", "true");
    Response resp = Http.post3("localhost:18880" + request.getRequestURI(), body.toString(), header,
            60 * 60 * 1000);
    return new ResponseEntity(Streams.readBytesAndClose(resp.getStream()),
            HttpStatus.valueOf(resp.getStatus()));
}
```

TOTP 两边都有。Java 是 `GET /totp`，返回裸字符串。`VueResponseAdvice` 对 `String` 返回值不包 `{code,data}`。Go 是 `POST /api/totp`。`mpm-vue3` 调的是 `POST /totp`，经上面的转发落到 Go。

```java
@GetMapping("/totp")
public String getTotp() {
    Base32 base32 = new Base32();
    byte[] bytes = base32.decode(totpSecretKey);
    String hexKey = Hex.encodeHexString(bytes);
    return TOTP.getOTP(hexKey);
}
```

```java
if (!request.getURI().toString().contains("/api/") || Lang.equals(String.class, body.getClass())) {
    return body; // skip not api
}
return NutMap.NEW().setv("code", 0).setv("data", body);
```

`FingerPrint`（`mpm-server/src/main/java/org/mpm/server/comp/FingerPrint.java`）是感知哈希，只被 `FingerPrintTest` 引用。上传去重走的是 md5 + sha1 + size，两边都有，没有把指纹比对接进主流程。正文不收录这个类。

视频拍摄时间：Java 的 `saveVideo` 用文件 `lastModified`，注释写着还没取到视频自身的时间。Go 用 ffprobe 的 creation time，这条是 Go 更完整。
