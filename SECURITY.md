# Security

html2shot runs in the browser and has no dependencies. To take a screenshot it reads the element's computed styles, fetches the images, fonts and stylesheets the element uses (with CORS, from the URLs already on the page, or through the `proxy` you configure), and briefly adds a hidden iframe to read the browser's default styles. It never changes the page and sends nothing anywhere else.

A screenshot contains whatever the element shows, including typed form values (password fields stay masked). Use `filter` to leave out anything that shouldn't be in the image.

If you set `proxy`, html2shot sends image URLs to it. Only use a proxy you control, and restrict which hosts it will fetch so it can't be used for server-side request forgery.

## Reporting a vulnerability

Please report security problems privately through [GitHub's private vulnerability reporting](https://github.com/html2shot/html2shot/security/advisories/new), not in a public issue. You will get a reply within a few days.

## Supported versions

| Version | Supported |
| ------- | --------- |
| 1.x     | ✅        |
