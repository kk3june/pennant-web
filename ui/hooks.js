// 화면 동작 모듈들이 app.js를 거꾸로 불러오지 않도록, 화면 다시 그리기를 여기에 담아 둔다.
// app.js가 시작할 때 render를 채운다.
export const ui = { fullField: false, render: () => {} };
