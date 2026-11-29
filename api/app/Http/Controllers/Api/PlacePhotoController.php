<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Place;
use App\Services\Places\PlacePhotos;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class PlacePhotoController extends Controller
{
    public function store(Request $request, int $id, PlacePhotos $photos): JsonResponse
    {
        Place::findOrFail($id);
        // Base64 in JSON works the same from the web and Android pickers. ~8 MB of image.
        $data = $request->validate(['image' => ['required', 'string', 'max:11000000']]);
        $photos->add($request->user(), $id, $data['image']);

        return response()->json(['photos' => $photos->forCouple($request->user(), $id)], 201);
    }

    public function destroy(Request $request, int $id, PlacePhotos $photos): JsonResponse
    {
        $photos->delete($request->user(), $id);

        return response()->json(['deleted' => true]);
    }

    /** No login here: the route only accepts the signed, expiring links the API hands out. */
    public function file(int $photo, PlacePhotos $photos): Response
    {
        return $photos->response($photo);
    }
}
