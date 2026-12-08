<?php
declare(strict_types=1);
namespace LordDungeon\Models;

use LordDungeon\Core\JsonRepository;

/** Catálogo compatível com exports antigos (array raiz) e formato atual { assets: [] }. */
final class AssetModel extends JsonCollectionModel
{
    public function __construct(JsonRepository $repo) { parent::__construct($repo, 'assets'); }

    public function all(): array
    {
        $document = $this->repo->read();
        return array_is_list($document) ? $document : ($document['assets'] ?? []);
    }

    public function save(array $asset, ?int $id = null): array
    {
        $items = $this->all();
        $id ??= (int)($asset['id'] ?? 0);
        foreach ($items as $index => $current) {
            if ($id > 0 && (int)($current['id'] ?? 0) === $id) {
                $asset['id'] = $id;
                $items[$index] = $asset;
                $this->repo->write(['assets' => $items]);
                return $asset;
            }
        }
        $asset['id'] = max(array_column($items, 'id') ?: [0]) + 1;
        $items[] = $asset;
        $this->repo->write(['assets' => $items]);
        return $asset;
    }

    public function delete(int $id): bool
    {
        $items = $this->all();
        $updated = array_values(array_filter($items, fn(array $asset): bool => (int)($asset['id'] ?? 0) !== $id));
        $this->repo->write(['assets' => $updated]);
        return count($items) !== count($updated);
    }
}
