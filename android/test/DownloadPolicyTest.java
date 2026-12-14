package io.github.shovelshit.apkstore;

public final class DownloadPolicyTest {
    private static void check(boolean value, String message) {
        if (!value) throw new AssertionError(message);
    }

    private static void equal(String expected, String actual) {
        check(expected.equals(actual), "expected " + expected + " but got " + actual);
    }

    public static void main(String[] args) {
        for (String url : new String[]{"https://store.ltools.asia/store/file?url=synthetic", "https://store.ltools.asia/file?url=synthetic", "https://ltools.asia/store/file?url=synthetic", "https://ltools.asia/store/api/github/asset?id=1"}) {
            check(DownloadPolicy.storeCookieTarget(url), "protected download needs Cookie: " + url);
        }
        for (String url : new String[]{"http://store.ltools.asia/file", "https://store.ltools.asia.evil.example/file", "https://evil.example/file", "https://ltools.asia/file", "https://store.ltools.asia:8443/file", "https://user@store.ltools.asia/file", "https://store.ltools.asia/android/update.json", "https://github.com/sample/repo/releases/download/v1/app.apk"}) {
            check(!DownloadPolicy.storeCookieTarget(url), "public or untrusted download must not receive Cookie: " + url);
        }
        String asset = "https://store.ltools.asia/store/api/github/asset?account=shovelshit&repo=shovelshit%2Fmy-knowledge-base&id=690802170";
        // Short-lived delivery stays on the existing protected asset path, so
        // old DownloadManager clients attach Cookie without a new header bridge.
        for (String origin : new String[]{"https://store.ltools.asia", "https://ltools.asia"}) {
            String delivery = origin + "/store/api/github/asset?account=sample&repo=sample%2Frepo&id=1&delivery=synthetic";
            check(DownloadPolicy.storeCookieTarget(delivery), "asset delivery needs Cookie");
            String apk = DownloadPolicy.fileName(delivery,
                    "attachment; filename*=UTF-8''synthetic.apk", "application/vnd.android.package-archive");
            equal("synthetic.apk", apk);
            check(DownloadPolicy.isInstallable(apk, "application/vnd.android.package-archive"), "streamed APK remains installable");
            check(!DownloadPolicy.isInstallable(apk, "application/json"), "rejected delivery JSON must not install");
        }
        equal("release-manifest.json", DownloadPolicy.fileName(asset,
                "attachment; filename*=UTF-8''release-manifest.json", "application/json"));
        equal("发布清单.json", DownloadPolicy.fileName(asset,
                "attachment; filename*=UTF-8''%E5%8F%91%E5%B8%83%E6%B8%85%E5%8D%95.json", "application/json"));
        equal("safe.json", DownloadPolicy.fileName(asset,
                "attachment; filename*=UTF-8''..%2F..%2Fsafe.json", "application/json"));
        equal("app.apk", DownloadPolicy.fileName("https://example.com/app.apk", null,
                "application/vnd.android.package-archive"));
        check(!DownloadPolicy.isInstallable("release-manifest.json", "application/json"), "JSON cannot install");
        check(!DownloadPolicy.isInstallable("app.apk", "application/json"), "JSON body cannot install");
        check(DownloadPolicy.isInstallable("app.apk", "application/octet-stream"), "APK filename can install");
        check(!DownloadPolicy.completedSuccessfully(16), "failed broadcast cannot signal success");
        check(DownloadPolicy.completedSuccessfully(8), "successful broadcast can signal success");
        equal("等待中", DownloadPolicy.statusText(1, 0));
        equal("等待网络连接", DownloadPolicy.statusText(4, 2));
        equal("HTTP 403", DownloadPolicy.statusText(16, 403));
        equal("文件已存在", DownloadPolicy.statusText(16, 1009));
        equal("无法恢复下载", DownloadPolicy.statusText(16, 1008));
        String first = DownloadPolicy.destination("release-manifest.json");
        String second = DownloadPolicy.destination("release-manifest.json");
        check(first.matches("ApkStore/[0-9a-f-]{36}/release-manifest\\.json"), "destination preserves name in private task directory");
        check(!first.equals(second), "each task gets a new destination");
        equal("下载中", DownloadPolicy.statusText(2, 0));
    }
}
