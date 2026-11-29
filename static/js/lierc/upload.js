// Uploads an image (or video) file to our image host and returns its link.
// Throws an Error with the host's message; one with .network set when the
// request didn't get an answer.
export async function upload_image(file) {
  let response;
  try {
    response = await fetch("https://relaychat.party/img/", {
      method: "PUT",
      headers: { 'content-type': file.type },
      body: file
    });
  }
  catch (error) {
    const e = new Error("Couldn't upload the file");
    e.network = true;
    throw e;
  }

  let res;
  try {
    res = await response.json();
  } catch (error) {
    res = { error: String(error) };
  }

  if (response.status != 200)
    throw new Error(res['data'] ? res['data']['error'] : res['error']);

  return res.data.link;
}
