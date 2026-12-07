let isZoomed = false;
let zoomScale = 1;

window.onload = function() {
    document.getElementById('zoomButton').addEventListener('click', toggleZoom);
}

function toggleZoom() {
    console.log("Zoom button");
    if (!isZoomed) {
        zoomScale = Math.min(zoomScale + 0.5, 2);
        isZoomed = true;
    } else {
        zoomScale = Math.max(zoomScale - 0.5, 1);
        isZoomed = false;
    }
    document.body.style.transform = 'scale(' + zoomScale + ')';
    document.body.style.transformOrigin = 'top left';
}