"""Generate a new PDF from the reviewed public HTML only, during the Render build.
Install: py -m pip install pymupdf playwright
Then: py -m playwright install chromium
Run: python build_whitepaper.py
"""
from pathlib import Path
import shutil
import tempfile
import pymupdf

DEST = Path(__file__).resolve().parent
TITLE = 'Rightful (RTFL) Whitepaper'

def make_pdf(source, target):
    import pymupdf as fitz
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which("chromium") or None)
        page=browser.new_page(offline=True, java_script_enabled=False)
        page.route('**/*', lambda route: route.abort())
        page.set_content(source, wait_until='load')
        raw=page.pdf(print_background=True, prefer_css_page_size=True)
        browser.close()
    with fitz.open(stream=raw,filetype='pdf') as pdf:
        pdf.set_metadata({'title':TITLE,'author':'Project Redbird','subject':'Rightful Utility Token','creator':'Project Redbird','producer':'Project Redbird','creationDate':'','modDate':'','keywords':'','trapped':''})
        pdf.del_xml_metadata()
        pdf.save(target,garbage=4,clean=True,deflate=True)

def main():
    source = (DEST / 'redbird-whitepaper.html').read_text(encoding='utf-8')
    # Inline only the trusted local stylesheet for offline PDF rendering.
    link = '<link rel="stylesheet" href="style.css">'
    if source.count(link) != 1:
        raise ValueError('Expected one whitepaper stylesheet link')
    css = (DEST / 'style.css').read_text(encoding='utf-8')
    source = source.replace(link, '<style>' + css + '</style>')
    with tempfile.TemporaryDirectory(prefix='whitepaper-') as tmp:
        target = Path(tmp) / 'rightful-whitepaper.pdf'
        make_pdf(source, target)
        with pymupdf.open(target) as pdf:
            assert pdf.page_count > 0
            for key in ('author', 'creator', 'producer'):
                if pdf.metadata.get(key) != 'Project Redbird':
                    raise ValueError('Unexpected PDF metadata: ' + key)
            if pdf.embfile_count() or pdf.get_xml_metadata():
                raise ValueError('Unexpected embedded files or XML metadata')
            for page in pdf:
                if page.first_annot or page.first_widget:
                    raise ValueError('Unexpected annotation or form')
            print(f'PDF checked: {pdf.page_count} pages.')
        staged = DEST / 'rightful-whitepaper.pdf.tmp'
        shutil.copyfile(target, staged)
        staged.replace(DEST / 'rightful-whitepaper.pdf')
    print('PDF generated for static deployment.')

if __name__ == '__main__':
    main()
